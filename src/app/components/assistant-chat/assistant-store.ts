import { Injectable, Signal, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import {
  EMPTY,
  Observable,
  Subject,
  catchError,
  concat,
  defer,
  distinctUntilChanged,
  filter,
  finalize,
  ignoreElements,
  map,
  mergeMap,
  of,
  startWith,
  switchMap,
  tap,
} from 'rxjs';
import { DEMO_FULL_TEXT, isDemoFull } from '../../services/demo';
import { Card, CardsService, DraftCard } from '../../services/cards';
import { CategoryItem, CategoryService } from '../../services/category';
import {
  AdapterEvent,
  AssistantAdapter,
  HistoryMessage,
  HttpFailure,
  ProposeCardsArgs,
  RuntimeMessage,
  TOOL_PROPOSE_CARDS,
} from './assistant-adapter';
import { ContextDraft, buildContext } from './assistant-context';
import { clip, normalizeCards, normalizeCategoryName } from './assistant-draft';
import {
  AssistantDraft,
  AssistantTurn,
  DraftTarget,
  SavedResult,
  TurnError,
  TurnPart,
} from './assistant-model';

// Сообщений пользователя в одном чате и длина одного сообщения (в code units, как maxlength поля).
export const MESSAGE_LIMIT = 30;
export const MESSAGE_MAX_LENGTH = 1000;

// Объём списков, которые уходят модели: ответ инструмента идёт в запрос целиком.
const CARDS_WITH_DEFINITIONS_MAX = 200;
const CARDS_TO_MODEL_MAX = 500;
const DEFINITION_TO_MODEL_MAX = 80;
// Дольше id категории не бывает; из адреса с мусором в <context> ничего не берём.
const CATEGORY_ID_MAX = 64;

// События для оболочки панели: фокус, прокрутка и live-регион живут в компонентах, а хранилище
// только сообщает, что произошло.
export type AssistantEvent =
  // Сообщение отправлено (ход создан или повторён): «Assistant is replying», прокрутка вниз.
  | { type: 'sent'; turn: AssistantTurn }
  // Ответ закончен; text — все текстовые части подряд, может быть пустым (был только черновик).
  | { type: 'replyFinished'; turn: AssistantTurn; text: string }
  // Ход закончился ошибкой (с ней в панели появился блок с role="alert").
  | { type: 'replyFailed'; turn: AssistantTurn; error: TurnError }
  | { type: 'draftReady'; turn: AssistantTurn; draft: AssistantDraft }
  | { type: 'cardRemoved'; draft: AssistantDraft; left: number }
  | { type: 'draftCancelled'; draft: AssistantDraft }
  | { type: 'saveStarted'; draft: AssistantDraft }
  | { type: 'saveFinished'; draft: AssistantDraft; outcome: 'saved' | 'failed' | 'gone' }
  | { type: 'newChat' };

interface ActiveRun {
  turn: AssistantTurn;
  // Номер запуска: инструмент, начатый в прежнем запуске, не показывает черновик в новом.
  epoch: number;
}

type TargetResult = { ok: true; target: DraftTarget } | { ok: false; message: string };

// Ошибка чтения для модели: обычный результат инструмента, ход не падает.
function toolError(message: string): { status: 'error'; message: string } {
  return { status: 'error', message };
}

function categoryIdFromUrl(router: Router, url: string): string | null {
  const segments = router.parseUrl(url).root.children['primary']?.segments ?? [];
  const id = segments[1]?.path;
  const matches =
    segments.length === 3 && segments[0].path === 'category' && segments[2].path === 'cards';
  return matches && id && id.length <= CATEGORY_ID_MAX ? id : null;
}

// Определения короче, а у больших категорий их нет совсем: модели нужны названия, чтобы не
// предлагать повторы, а не полный текст. Заметки модели не отправляются никогда.
function cardsForModel(cards: Card[]): { title: string; definition?: string }[] {
  const list = cards.slice(0, CARDS_TO_MODEL_MAX);
  if (cards.length > CARDS_WITH_DEFINITIONS_MAX) return list.map((card) => ({ title: card.title }));
  return list.map((card) => ({
    title: card.title,
    definition:
      card.definition.length > DEFINITION_TO_MODEL_MAX
        ? `${clip(card.definition, DEFINITION_TO_MODEL_MAX)}…`
        : card.definition,
  }));
}

function classifyFailure(failure: HttpFailure | null): TurnError {
  if (failure?.status === 429 && failure.code === 'ASSISTANT_DAILY_LIMIT') {
    return { kind: 'limit', retryAfterSec: failure.retryAfterSec };
  }
  if (failure?.status === 429 && failure.code === 'ASSISTANT_DEMO_LIMIT') {
    return { kind: 'demoLimit' };
  }
  if (failure?.status === 503 && failure.code === 'ASSISTANT_UNAVAILABLE') {
    return { kind: 'unavailable' };
  }
  if (failure?.status === 413 && failure.code === 'ASSISTANT_CHAT_TOO_LONG') {
    return { kind: 'tooLong' };
  }
  return { kind: 'reply' };
}

function upsertText(parts: TurnPart[], key: string, text: string): TurnPart[] {
  const index = parts.findIndex((part) => part.kind === 'text' && part.key === key);
  if (index === -1) return [...parts, { kind: 'text', key, text }];
  const existing = parts[index];
  if (existing.kind === 'text' && existing.text === text) return parts;
  return parts.map((part, i) => (i === index ? { kind: 'text', key, text } : part));
}

function textOf(turn: AssistantTurn): string[] {
  return turn.parts().flatMap((part) => (part.kind === 'text' ? [part.text] : []));
}

function toSavedRequest(draft: AssistantDraft): DraftCard[] {
  return draft
    .cards()
    .map(({ title, definition, notes }) =>
      notes ? { title, definition, notes } : { title, definition },
    );
}

// Состояние чата помощника: стенограмма, история для модели, черновики, предел сообщений.
// Провайдится компонентом чата и живёт вместе с ним; после выхода из аккаунта чат начинается заново.
// Хранилище не трогает фокус, прокрутку и live-регион (это дело компонентов) и не подписывается
// на запросы, кроме собственных конвейеров в конструкторе.
@Injectable()
export class AssistantStore {
  private readonly categories = inject(CategoryService);
  private readonly cardsService = inject(CardsService);
  private readonly router = inject(Router);

  private readonly turnList = signal<AssistantTurn[]>([]);
  private readonly draftList = signal<AssistantDraft[]>([]);
  private readonly running = signal(false);
  private readonly chatTooLong = signal(false);

  /** Стенограмма: ходы по порядку. */
  readonly turns: Signal<AssistantTurn[]> = this.turnList.asReadonly();
  /** Все черновики чата по порядку. */
  readonly drafts: Signal<AssistantDraft[]> = this.draftList.asReadonly();
  /** Идёт ход (в том числе подготовка контекста): отправка игнорируется, вместо Send — Stop. */
  readonly busy: Signal<boolean> = this.running.asReadonly();
  /** Сколько сообщений пользователя ещё можно отправить; не входят отклонённые 429/503/413. */
  readonly remaining = computed(
    () => MESSAGE_LIMIT - this.turnList().filter((turn) => turn.counted()).length,
  );
  /** Поле ввода закрыто: достигнут предел сообщений или сервер ответил, что чат слишком велик. */
  readonly full = computed(() => this.remaining() <= 0 || this.chatTooLong());
  readonly isEmpty = computed(() => this.turnList().length === 0);
  /** Категория из адреса /category/:id/cards или null. Для подсказки и ссылки «Open category». */
  readonly openCategoryId: Signal<string | null>;
  /** Есть черновик, который можно потерять: active или saveFailed с карточками (saving не в счёт). */
  readonly hasUnsavedDraft = computed(() =>
    this.draftList().some(
      (draft) => (draft.state() === 'active' || draft.state() === 'saveFailed') && !draft.empty(),
    ),
  );
  /** Последний ход, у которого доступен «Retry» (ошибка ответа вида reply), иначе null. */
  readonly retryTurn = computed(() => {
    const last = this.turnList().at(-1);
    const error = last?.error();
    return !this.running() && last?.state() === 'error' && error?.kind === 'reply' ? last : null;
  });

  private readonly eventSubject = new Subject<AssistantEvent>();
  readonly events$: Observable<AssistantEvent> = this.eventSubject.asObservable();

  private readonly adapter: AssistantAdapter;
  // Что видно модели: сообщения до текущего хода (и после него, когда ход закончен).
  private history: HistoryMessage[] = [];
  private active: ActiveRun | null = null;
  private epoch = 0;
  private turnSeq = 0;
  private draftSeq = 0;
  // id → имя категорий, которые портал видел; нужна для <context> и для проверки id из черновика.
  private readonly names = new Map<string, string>();

  // Запуск хода: его <context> собирается в конвейере (может понадобиться запрос имени категории).
  // null отменяет сборку (Stop, New chat).
  private readonly run$ = new Subject<AssistantTurn | null>();
  private readonly save$ = new Subject<AssistantDraft>();

  constructor() {
    this.openCategoryId = toSignal(
      this.router.events.pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        map((event) => categoryIdFromUrl(this.router, event.urlAfterRedirects)),
        startWith(categoryIdFromUrl(this.router, this.router.url)),
        distinctUntilChanged(),
      ),
      { requireSync: true },
    );

    this.adapter = new AssistantAdapter({
      listCategories: (search) => this.listCategories(search),
      listCards: (categoryId) => this.listCards(categoryId),
      proposeCards: (args) => this.proposeCards(args),
    });

    // Ответ модели.
    this.adapter.events$
      .pipe(takeUntilDestroyed())
      .subscribe((event) => this.onAdapterEvent(event));

    // Сборка <context> перед отправкой: пока идёт запрос имени, ход уже показан как thinking,
    // а Stop и New chat отменяют сборку через null. Чтение: switchMap, отмена при уходе последняя.
    this.run$
      .pipe(
        switchMap((turn) => (turn ? this.buildContent(turn) : EMPTY)),
        takeUntilDestroyed(),
      )
      .subscribe(({ turn, content }) => this.dispatch(turn, content));

    // Сохранение черновиков. Запись: takeUntilDestroyed перед mergeMap, запрос уже идущий
    // уход со страницы не прерывает, а его tap обновляет черновик. Двойной клик отсекает
    // состояние `saving` в saveDraft, поэтому параллельные записи — только разных черновиков.
    this.save$
      .pipe(
        takeUntilDestroyed(),
        mergeMap((draft) =>
          this.saveRequest(draft).pipe(
            tap((saved) => this.onSaved(draft, saved)),
            catchError((error: unknown) => {
              this.onSaveFailed(draft, error);
              return EMPTY;
            }),
          ),
        ),
      )
      .subscribe();

    // Имя категории могло измениться или категория исчезнуть: забываем, что видели.
    this.categories.changed$
      .pipe(
        filter((change) => change.kind !== 'add'),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.names.clear());
  }

  // --- Команды компонентов ---------------------------------------------------------------

  /** Отправить сообщение. false — не отправлено (пусто, длиннее 1000, идёт ответ, чат полон). */
  send(text: string): boolean {
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > MESSAGE_MAX_LENGTH || this.busy() || this.full()) return false;
    const turn = new AssistantTurn(++this.turnSeq, trimmed);
    turn.internal.base = this.history;
    turn.internal.openCategoryId = this.openCategoryId();
    this.turnList.update((turns) => [...turns, turn]);
    this.startRun(turn);
    return true;
  }

  /** Остановить ответ: полученный текст остаётся, запрос и инструменты прерываются. */
  stop(): void {
    const run = this.active;
    if (!run) return;
    const turn = run.turn;
    this.endRun();
    turn.state.set('stopped');
    this.history = [...turn.internal.base, this.userMessage(turn), ...this.partialAssistant(turn)];
    this.adapter.stop();
  }

  /** Повторить последний запрос с тем же текстом и <context>; прежняя попытка заменяется. */
  retry(): void {
    const turn = this.retryTurn();
    if (!turn) return;
    this.history = turn.internal.base;
    this.startRun(turn);
  }

  /** Новый чат: остановить ответ, очистить стенограмму, черновики и историю. */
  newChat(): void {
    this.endRun();
    this.adapter.reset();
    this.turnList.set([]);
    this.draftList.set([]);
    this.history = [];
    this.chatTooLong.set(false);
    this.eventSubject.next({ type: 'newChat' });
  }

  removeCard(draft: AssistantDraft, key: number): void {
    if (!draft.editable()) return;
    const row = draft.cards().find((card) => card.key === key);
    if (!row) return;
    draft.cards.update((rows) => rows.filter((card) => card.key !== key));
    draft.removed.update((titles) => [...titles, row.title]);
    this.eventSubject.next({ type: 'cardRemoved', draft, left: draft.count() });
  }

  cancelDraft(draft: AssistantDraft): void {
    if (!draft.editable()) return;
    draft.state.set('cancelled');
    this.eventSubject.next({ type: 'draftCancelled', draft });
  }

  /** Create, а после ошибки Retry: один запрос, повторный вызов во время сохранения ничего не делает. */
  saveDraft(draft: AssistantDraft): void {
    if (!draft.canSave()) return;
    draft.state.set('saving');
    this.eventSubject.next({ type: 'saveStarted', draft });
    this.save$.next(draft);
  }

  // --- Ход -------------------------------------------------------------------------------

  private startRun(turn: AssistantTurn): void {
    turn.parts.set([]);
    turn.error.set(null);
    turn.state.set('thinking');
    turn.counted.set(true);
    turn.internal.proposePending = false;
    turn.internal.handlersActive = 0;
    turn.internal.awaitingDone = false;
    this.epoch += 1;
    this.active = { turn, epoch: this.epoch };
    this.running.set(true);
    this.eventSubject.next({ type: 'sent', turn });
    // Повтор уходит с прежним <context>, остальное собирается заново.
    if (turn.internal.content !== null) this.dispatch(turn, turn.internal.content);
    else this.run$.next(turn);
  }

  private endRun(): void {
    this.active = null;
    this.epoch += 1;
    this.running.set(false);
    this.run$.next(null);
  }

  private buildContent(turn: AssistantTurn): Observable<{ turn: AssistantTurn; content: string }> {
    const openId = turn.internal.openCategoryId;
    // Имя нужно <context>; не вышло узнать — уходит один id, отправку это не срывает.
    const lookup$ =
      openId && !this.names.has(openId)
        ? this.categories.findCategories('').pipe(
            tap((items) => this.remember(items)),
            catchError(() => EMPTY),
          )
        : EMPTY;
    return concat(
      lookup$.pipe(ignoreElements()),
      defer(() => of({ turn, content: `${turn.text}\n\n${this.composeContext(openId)}` })),
    );
  }

  private dispatch(turn: AssistantTurn, content: string): void {
    if (this.active?.turn !== turn) return;
    turn.internal.content = content;
    this.adapter.run([...turn.internal.base, { role: 'user', content }]);
  }

  private composeContext(openId: string | null): string {
    const last = this.draftList().at(-1);
    return buildContext({
      openCategory: openId ? { id: openId, name: this.names.get(openId) ?? null } : null,
      draft: last ? this.contextDraft(last) : null,
    });
  }

  private contextDraft(draft: AssistantDraft): ContextDraft {
    const removed = draft.removed();
    const state = draft.state();
    if ((state === 'active' || state === 'saveFailed') && draft.empty()) {
      return { status: 'emptied', removed };
    }
    switch (state) {
      case 'saved':
        return { status: 'saved', saved: this.savedFor(draft), removed };
      case 'saving':
        return { status: 'saving', removed };
      case 'cancelled':
      case 'replaced':
        return { status: 'cancelled', removed };
      case 'saveFailed':
        return { status: 'failed', removed };
      case 'gone':
        return { status: 'gone', removed };
      case 'active':
        return { status: 'waiting', removed };
    }
  }

  private savedFor(draft: AssistantDraft): ContextDraft['saved'] {
    const saved = draft.saved();
    return saved
      ? { count: saved.count, category: { id: saved.categoryId, name: saved.categoryName } }
      : undefined;
  }

  private userMessage(turn: AssistantTurn): HistoryMessage {
    return { role: 'user', content: turn.internal.content ?? turn.text };
  }

  // Полученный текст как ответ ассистента: модель видит, что уже сказано.
  private partialAssistant(turn: AssistantTurn): HistoryMessage[] {
    const text = textOf(turn).join('\n\n');
    return text ? [{ role: 'assistant', content: text, toolCalls: [] }] : [];
  }

  private onAdapterEvent(event: AdapterEvent): void {
    const run = this.active;
    // Нет хода — это эхо stop()/reset() или чужой снимок.
    if (!run) return;
    if (event.kind === 'messages') this.reconcile(run.turn, event.messages);
    else this.settle(run.turn, event);
  }

  // Снимок сообщений runtime → части ответа. Текст каждого сообщения ассистента — своя часть
  // (ключ — id сообщения), черновики вставляет обработчик инструмента между ними.
  private reconcile(turn: AssistantTurn, messages: RuntimeMessage[]): void {
    let parts = turn.parts();
    let proposePending = false;
    for (const message of messages.slice(turn.internal.base.length + 1)) {
      if (message.role !== 'assistant') continue;
      const text = (typeof message.content === 'string' ? message.content : '').trim();
      if (text) parts = upsertText(parts, message.id, text);
      if (
        message.toolCalls?.some(
          (call) => call.name === TOOL_PROPOSE_CARDS && call.status === 'pending',
        )
      ) {
        proposePending = true;
      }
    }
    if (parts !== turn.parts()) turn.parts.set(parts);
    turn.internal.proposePending = proposePending;
    if (!proposePending) turn.internal.awaitingDone = false;
    this.refreshState(turn);
  }

  // thinking — пока нет ни текста, ни черновика; preparingDraft — вызов propose_cards уже идёт,
  // а черновика ещё нет. Вызов остаётся pending, пока обработчик не вернёт ответ, поэтому после
  // показа черновика ждём, пока он станет done (awaitingDone), чтобы блок не вспыхнул заново.
  private refreshState(turn: AssistantTurn): void {
    if (!turn.inFlight()) return;
    const { proposePending, handlersActive, awaitingDone } = turn.internal;
    const preparing = proposePending && (handlersActive > 0 || !awaitingDone);
    turn.state.set(preparing ? 'preparingDraft' : turn.parts().length ? 'streaming' : 'thinking');
  }

  private settle(turn: AssistantTurn, event: Extract<AdapterEvent, { kind: 'settled' }>): void {
    this.active = null;
    this.running.set(false);
    const hasDraft = turn.parts().some((part) => part.kind === 'draft');
    const hasText = textOf(turn).length > 0;

    if (!event.error) {
      // Пустой ответ без черновика — тоже ошибка ответа.
      if (!hasDraft && !hasText) this.failTurn(turn, { kind: 'reply' });
      else this.finishTurn(turn, event.messages);
      return;
    }

    // Упал завершающий запрос после показанного черновика: пользователю нужен черновик, а не
    // ошибка. Недописанная фраза откатывается из истории, так что и в стенограмме её не оставляем.
    if (hasDraft) {
      const kept = new Set(event.messages.map((message) => ('id' in message ? message.id : '')));
      turn.parts.update((parts) =>
        parts.filter((part) => part.kind === 'draft' || kept.has(part.key)),
      );
      this.finishTurn(turn, event.messages);
      return;
    }
    this.failTurn(turn, classifyFailure(event.failure));
  }

  private finishTurn(turn: AssistantTurn, messages: RuntimeMessage[]): void {
    turn.state.set('done');
    this.history = messages.filter(
      (message): message is Extract<RuntimeMessage, { role: 'user' | 'assistant' }> =>
        message.role === 'user' || message.role === 'assistant',
    );
    this.eventSubject.next({ type: 'replyFinished', turn, text: textOf(turn).join('\n\n') });
  }

  private failTurn(turn: AssistantTurn, error: TurnError): void {
    turn.state.set('error');
    turn.error.set(error);
    if (error.kind === 'reply') {
      // Вопрос остаётся в истории вместе с полученной частью ответа; Retry начнёт с base.
      this.history = [
        ...turn.internal.base,
        this.userMessage(turn),
        ...this.partialAssistant(turn),
      ];
    } else {
      // Без ответа сервера сообщение для модели не существует и в предел не входит.
      this.history = turn.internal.base;
      turn.counted.set(false);
      if (error.kind === 'tooLong') this.chatTooLong.set(true);
    }
    this.eventSubject.next({ type: 'replyFailed', turn, error });
  }

  // --- Инструменты -----------------------------------------------------------------------

  private remember(items: CategoryItem[]): void {
    for (const item of items) this.names.set(item.id, item.name);
  }

  private listCategories(search: string): Observable<unknown> {
    return this.categories.findCategories(search).pipe(
      tap((items) => this.remember(items)),
      map((items) => items.map(({ id, name }) => ({ id, name }))),
      catchError(() => of(toolError('Could not load the categories.'))),
    );
  }

  private listCards(categoryId: string): Observable<unknown> {
    return this.cardsService.loadAllCards(categoryId).pipe(
      map(cardsForModel),
      catchError((error: { status?: number }) =>
        of(toolError(error?.status === 404 ? 'Category not found.' : 'Could not load the cards.')),
      ),
    );
  }

  private proposeCards(args: ProposeCardsArgs): Observable<unknown> {
    const run = this.active;
    if (!run) return of(toolError('Cancelled.'));
    const { turn, epoch } = run;
    const cards = normalizeCards(args.cards);
    if (!cards.length) return of(toolError('No valid cards: each needs a title and a definition.'));

    turn.internal.handlersActive += 1;
    return this.resolveTarget(args).pipe(
      map((result) => {
        // Пока искали категорию, ответ могли остановить: черновик на экран не выводим.
        if (this.active?.epoch !== epoch) return toolError('Cancelled.');
        if (!result.ok) return toolError(result.message);
        this.showDraft(turn, result.target, cards);
        return { status: 'shown', cards: cards.length };
      }),
      finalize(() => {
        turn.internal.handlersActive -= 1;
        turn.internal.awaitingDone = true;
        this.refreshState(turn);
      }),
    );
  }

  // Существующая категория — известный портал id (из списка, контекста или созданная в чате);
  // незнакомый id проверяем запросом. Нет такой, но есть имя — новая категория.
  private resolveTarget(args: ProposeCardsArgs): Observable<TargetResult> {
    const id = typeof args.categoryId === 'string' ? args.categoryId.trim() : '';
    const name = normalizeCategoryName(args.newCategoryName);
    const resolve = (known: string | undefined): TargetResult => {
      if (known !== undefined) {
        return { ok: true, target: { kind: 'existing', categoryId: id, categoryName: known } };
      }
      if (name) return { ok: true, target: { kind: 'new', categoryName: name } };
      return {
        ok: false,
        message: id
          ? 'Category not found. Use an id from list_categories or pass newCategoryName.'
          : 'Pass categoryId of an existing category or newCategoryName for a new one.',
      };
    };
    if (!id) return of(resolve(undefined));
    const known = this.names.get(id);
    if (known !== undefined) return of(resolve(known));
    return this.categories.findCategories('').pipe(
      tap((items) => this.remember(items)),
      map(() => this.names.get(id)),
      catchError(() => of(undefined)),
      map(resolve),
    );
  }

  private showDraft(turn: AssistantTurn, target: DraftTarget, cards: DraftCard[]): void {
    const draft = new AssistantDraft(++this.draftSeq, target, cards);
    // Новый черновик заменяет прежний; уже идущее сохранение не трогаем.
    for (const earlier of this.draftList()) {
      if (earlier.state() === 'active' || earlier.state() === 'saveFailed') {
        earlier.state.set('replaced');
      }
    }
    this.draftList.update((list) => [...list, draft]);
    turn.parts.update((parts) => [...parts, { kind: 'draft', key: `draft-${draft.id}`, draft }]);
    this.eventSubject.next({ type: 'draftReady', turn, draft });
  }

  // --- Сохранение ------------------------------------------------------------------------

  private saveRequest(draft: AssistantDraft): Observable<SavedResult> {
    const cards = toSavedRequest(draft);
    const { target } = draft;
    if (target.kind === 'existing') {
      return this.cardsService.addCards(target.categoryId, cards).pipe(
        map((response) => ({
          count: response.items.length,
          categoryId: target.categoryId,
          categoryName: target.categoryName,
        })),
      );
    }
    return this.categories.addCategoryWithCards(target.categoryName, cards).pipe(
      map((response) => ({
        count: response.items.length,
        categoryId: response.category.id,
        categoryName: response.category.name,
      })),
    );
  }

  private onSaved(draft: AssistantDraft, saved: SavedResult): void {
    this.names.set(saved.categoryId, saved.categoryName);
    draft.saved.set(saved);
    draft.state.set('saved');
    this.emitSaveFinished(draft, 'saved');
  }

  private onSaveFailed(draft: AssistantDraft, error: unknown): void {
    // 404: категорию успели удалить, повтор бесполезен.
    const gone = (error as { status?: number } | null)?.status === 404;
    draft.saveMessage.set(isDemoFull(error) ? DEMO_FULL_TEXT : null);
    draft.state.set(gone ? 'gone' : 'saveFailed');
    this.emitSaveFinished(draft, gone ? 'gone' : 'failed');
  }

  // Сохранение, начатое в прежнем чате, на новый чат не влияет: события о нём не шлём.
  private emitSaveFinished(draft: AssistantDraft, outcome: 'saved' | 'failed' | 'gone'): void {
    if (this.draftList().includes(draft)) {
      this.eventSubject.next({ type: 'saveFinished', draft, outcome });
    }
  }
}
