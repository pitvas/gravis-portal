/* eslint-disable no-restricted-syntax --
   Единственный файл помощника, где допустимы Promise и await. hashbrown требует Promise
   от fetchImpl и от обработчиков инструментов, а его StateSignal.subscribe — собственный
   слушатель библиотеки, не RxJS. Всё, что выше (хранилище, компоненты), живёт по правилам
   portal-rxjs и видит только Observable событий и обычные методы. */
import { DestroyRef, inject } from '@angular/core';
import { Router } from '@angular/router';
import { createChatRuntime, createHttpTransport, s } from '@hashbrownai/core';
import type { Chat } from '@hashbrownai/core';
import { Observable, Subject, firstValueFrom, takeUntil } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../services/auth';
import { handleRefreshFailure } from '../../services/refresh-failure';

const ASSISTANT_URL = `${environment.apiBaseUrl}/api/assistant`;

// Предохранитель от зацикливания вызовов инструментов: больше запросов к модели за один ход
// пользователя не уходит, девятый не отправляется, ход кончается ошибкой ответа.
export const MAX_MODEL_REQUESTS = 8;

export type RuntimeMessage = Chat.Message<string, Chat.AnyTool>;
export type HistoryMessage = Chat.MessageInput<string, Chat.AnyTool>;

// Что сервер ответил до начала потока (статус, код из тела, Retry-After в секундах).
export interface HttpFailure {
  status: number;
  code: string | null;
  retryAfterSec: number | null;
}

export type AdapterEvent =
  // Снимок сообщений, пока идёт ход: растущий текст, вызовы инструментов.
  | { kind: 'messages'; messages: RuntimeMessage[] }
  // Ход закончился: успешно (error === undefined), с ошибкой или после stop().
  | {
      kind: 'settled';
      messages: RuntimeMessage[];
      error: Error | undefined;
      failure: HttpFailure | null;
    };

export interface ProposeCardsArgs {
  categoryId: string;
  newCategoryName: string;
  cards: { title: string; definition: string; notes: string }[];
}

// Обработчики инструментов отдают Observable: адаптер сам превращает его в Promise для hashbrown
// и отменяет, когда ход оборван (Stop, New chat, уход со страницы).
export interface AssistantToolHandlers {
  listCategories(search: string): Observable<unknown>;
  listCards(categoryId: string): Observable<unknown>;
  proposeCards(args: ProposeCardsArgs): Observable<unknown>;
}

export const TOOL_LIST_CATEGORIES = 'list_categories';
export const TOOL_LIST_CARDS = 'list_cards';
export const TOOL_PROPOSE_CARDS = 'propose_cards';

// Что получает модель, если ход отменён, пока инструмент ещё работал. Обычно ответ уже никому
// не нужен: запрос оборван, и до модели он не дойдёт.
const CANCELLED = { status: 'error', message: 'Cancelled.' };

function aborted(signal: AbortSignal): Observable<void> {
  return new Observable<void>((subscriber) => {
    const fire = () => {
      subscriber.next();
      subscriber.complete();
    };
    if (signal.aborted) {
      fire();
      return undefined;
    }
    signal.addEventListener('abort', fire, { once: true });
    return () => signal.removeEventListener('abort', fire);
  });
}

function parseRetryAfter(header: string | null): number | null {
  // Только число секунд; дата HTTP не используется (сервер её не шлёт).
  return header !== null && /^\d{1,9}$/.test(header.trim()) ? Number(header.trim()) : null;
}

// Тонкая обёртка над рантаймом чата hashbrown. Создаётся в инъекционном контексте (хранилищем),
// живёт и умирает вместе с ним. Без Angular-слоя @hashbrownai/angular: рантайм из core даёт
// синхронную подписку на каждое изменение (нужна, чтобы не потерять хвост ответа до отката при
// ошибке и Stop), не бросает при чтении в состоянии ошибки и не шлёт данные для разработки.
export class AssistantAdapter {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  private readonly eventSubject = new Subject<AdapterEvent>();
  readonly events$: Observable<AdapterEvent> = this.eventSubject.asObservable();

  private readonly runtime;
  private requests = 0;
  private failure: HttpFailure | null = null;
  private wasLoading = false;
  // После stop() и до следующего run(): запрос, который библиотека всё же успела запланировать,
  // не отправляется.
  private stopped = false;

  constructor(handlers: AssistantToolHandlers) {
    this.runtime = createChatRuntime({
      // Системную инструкцию и инструменты задаёт сервер, присланное отбрасывается. Здесь
      // только то, что требует библиотека.
      system: 'Gravis assistant',
      // Автоповторов нет: повтор — кнопка пользователя. debounce 0: без паузы перед запросом.
      retries: 0,
      debounce: 0,
      transport: createHttpTransport({
        baseUrl: ASSISTANT_URL,
        fetchImpl: (input, init) => this.fetchWithAuth(input, init),
      }),
      // Инструменты нужны на клиенте, чтобы вызовы модели исполнялись здесь. Схемы повторяют
      // серверные (gravis-api: services/assistant/tools.ts).
      tools: [
        this.tool(
          TOOL_LIST_CATEGORIES,
          "Returns the user's categories as a list of { id, name }.",
          s.object('Arguments', {
            search: s.string('Part of a category name, or an empty string for all categories'),
          }),
          (args: { search: string }) => handlers.listCategories(args.search),
        ),
        this.tool(
          TOOL_LIST_CARDS,
          'Returns the cards of one category as a list of { title, definition }. Use it to avoid duplicates.',
          s.object('Arguments', {
            categoryId: s.string('Category id from list_categories or from the context'),
          }),
          (args: { categoryId: string }) => handlers.listCards(args.categoryId),
        ),
        this.tool(
          TOOL_PROPOSE_CARDS,
          'Shows the user a draft of new cards with Create and Cancel buttons. Saves nothing by itself. Set exactly one of categoryId (existing category) and newCategoryName (a new category), and pass an empty string for the other.',
          s.object('Arguments', {
            categoryId: s.string('Id of an existing category, or an empty string'),
            newCategoryName: s.string('Name of a new category, or an empty string'),
            cards: s.array(
              'Cards',
              s.object('Card', {
                title: s.string('Title'),
                definition: s.string('Definition'),
                notes: s.string('Notes'),
              }),
            ),
          }),
          (args: ProposeCardsArgs) => handlers.proposeCards(args),
        ),
      ],
    });

    const unsubscribers = [
      // Подписка на сообщения идёт раньше подписки на isLoading: снимок ответа приходит до
      // 'settled' того же хода.
      this.runtime.messages.subscribe((messages) =>
        this.eventSubject.next({ kind: 'messages', messages }),
      ),
      this.runtime.isLoading.subscribe((loading) => this.onLoading(loading)),
    ];
    const teardown = this.runtime.start();
    inject(DestroyRef).onDestroy(() => {
      this.stop();
      unsubscribers.forEach((off) => off());
      teardown();
      this.eventSubject.complete();
    });
  }

  // Начинает ход: setMessages с хвостовым сообщением пользователя сам запускает запрос.
  run(history: HistoryMessage[]): void {
    this.stopped = false;
    this.requests = 0;
    this.failure = null;
    this.runtime.setMessages(history);
  }

  // Обрывает запрос и инструменты. Ответ, не дошедший до конца, runtime откатывает из своих
  // сообщений: хранилище держит собственную стенограмму.
  stop(): void {
    this.stopped = true;
    // Вне запроса runtime.stop() бросает исключение.
    if (this.runtime.isLoading()) this.runtime.stop();
  }

  // Чистый новый чат: после stop() setMessages([]) очищает и историю runtime.
  reset(): void {
    this.stop();
    this.runtime.setMessages([]);
    this.failure = null;
  }

  private onLoading(loading: boolean): void {
    const was = this.wasLoading;
    this.wasLoading = loading;
    if (!was || loading) return;
    this.eventSubject.next({
      kind: 'settled',
      messages: this.runtime.messages(),
      error: this.runtime.error(),
      failure: this.failure,
    });
  }

  // Инструмент в форме hashbrown: Promise наружу, Observable внутри.
  private tool<Args>(
    name: string,
    description: string,
    schema: s.HashbrownType,
    run: (args: Args) => Observable<unknown>,
  ): Chat.AnyTool {
    return {
      name,
      description,
      schema,
      handler: (args: Args, signal: AbortSignal) =>
        firstValueFrom(run(args).pipe(takeUntil(aborted(signal))), { defaultValue: CANCELLED }),
    };
  }

  // fetch для транспорта hashbrown: он идёт мимо HttpClient, поэтому Bearer, повтор после 401
  // и учёт запросов делаем здесь.
  private async fetchWithAuth(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    this.failure = null;
    if (this.stopped) throw new DOMException('Stopped by the user', 'AbortError');
    if (this.requests >= MAX_MODEL_REQUESTS) {
      throw new Error('Too many model requests in one turn');
    }
    this.requests += 1;

    const token = this.auth.token();
    let response = await fetch(input, withBearer(init, token));

    if (response.status === 401) {
      // Токен уже обновили, пока запрос был в пути: второй refresh не нужен.
      const current = this.auth.token();
      let fresh: string;
      if (current && current !== token) {
        fresh = current;
      } else {
        try {
          fresh = (await firstValueFrom(this.auth.refresh())).token;
        } catch (refreshErr) {
          handleRefreshFailure(this.auth, this.router, refreshErr);
          throw refreshErr;
        }
      }
      // Повтор один: повторный 401 уходит дальше как обычная ошибка ответа.
      response = await fetch(input, withBearer(init, fresh));
    }

    if (!response.ok) await this.rememberFailure(response);
    return response;
  }

  // hashbrown превращает HTTP-ошибку в TransportError со статусом, а код из тела виден ему только
  // в тексте сообщения: запоминаем статус, код и Retry-After сами.
  private async rememberFailure(response: Response): Promise<void> {
    let code: string | null = null;
    try {
      const body: unknown = await response.clone().json();
      const value = (body as { code?: unknown } | null)?.code;
      if (typeof value === 'string') code = value;
    } catch {
      // Тело не JSON: код неизвестен, ошибка останется обычной ошибкой ответа.
    }
    this.failure = {
      status: response.status,
      code,
      retryAfterSec: parseRetryAfter(response.headers.get('Retry-After')),
    };
  }
}

function withBearer(init: RequestInit | undefined, token: string | null): RequestInit {
  const headers = new Headers(init?.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return { ...init, headers };
}
