import { HttpParams } from '@angular/common/http';
import { Signal, computed, signal } from '@angular/core';
import {
  Observable,
  catchError,
  defer,
  filter,
  finalize,
  map,
  merge,
  of,
  takeWhile,
  tap,
  timer,
  EMPTY,
} from 'rxjs';
import { ListPage, PAGE_SIZE, SortOrder } from './list-page';
import { LoadStatus } from './load-status';

// Спиннер не раньше этой паузы, мс (как у .dialog-saving-overlay): на быстром ответе список
// не схлопывается в спиннер и обратно.
export const SEARCH_SPINNER_DELAY_MS = 200;

// Почему запрос ушёл: `load` — вход, страница, очистка поиска, Retry; `sort` — смена порядка;
// `refresh` — перезапрос после добавления, правки, удаления (live-регион о нём молчит).
export type ListReason = 'load' | 'sort' | 'refresh';

export interface ListRequest {
  page: number;
  sort: SortOrder;
  // Уже после trim; пустая строка — полный список.
  query: string;
  reason: ListReason;
}

// Параметры GET списка. Через HttpParams: Angular сам кодирует значения, & + и # не ломают адрес.
export function listParams(request: ListRequest): HttpParams {
  let params = new HttpParams()
    .set('page', String(request.page))
    .set('limit', String(PAGE_SIZE))
    .set('sort', request.sort);
  if (request.query) params = params.set('q', request.query);
  return params;
}

type Outcome<R> = { kind: 'spinner' } | { kind: 'ok'; response: R } | { kind: 'failed' };

// Состояние одного списка со страницами (категории или карточки): то, что на экране, и запрос
// в пути. Заменяет и полный список, и поиск: на экране всегда одно.
// Запуск — `run()`: холодный Observable, подписывается страница, а отмену прежнего запроса
// делает её switchMap.
//
// Экран меняется не при подписке на `run`, а когда есть что показать: по ответу, по ошибке или
// через SEARCH_SPINNER_DELAY_MS (тогда — спиннер). До этого прежний список остаётся целиком,
// и текст «No … match "{query}"» не появится рядом с результатом другого запроса. Если экран
// и так не список (первая загрузка, ошибка, спиннер), спиннер ставится сразу.
export class ListState<T> {
  private readonly _items = signal<T[]>([]);
  private readonly _page = signal(1);
  private readonly _total = signal<number | null>(null);
  private readonly _knownTotal = signal<number | null>(null);
  private readonly _query = signal('');
  private readonly _status = signal<LoadStatus>('idle');
  private readonly _pending = signal<ListReason | null>(null);

  // Записи на экране (для ошибки и спиннера пусто).
  readonly items: Signal<T[]> = this._items.asReadonly();
  // Номер страницы из ответа API (за концом списка это не запрошенный номер).
  readonly page: Signal<number> = this._page.asReadonly();
  // Число записей того списка, что на экране; null — «неизвестно», пока вместо него спиннер
  // другого запроса (старт поиска, очистка): место числа в строке остаётся пустым.
  readonly total: Signal<number | null> = this._total.asReadonly();
  // Последний пришедший total; нужен строке сортировки: выбор не пропадает на время запроса.
  readonly knownTotal: Signal<number | null> = this._knownTotal.asReadonly();
  // Запрос, которому соответствует экран ('' — полный список).
  readonly query: Signal<string> = this._query.asReadonly();
  readonly status: Signal<LoadStatus> = this._status.asReadonly();
  // Запрос в пути, без задержки спиннера: нужен live-региону, иначе два одинаковых итога подряд
  // не объявились бы. null — ничего не идёт.
  readonly pending: Signal<ListReason | null> = this._pending.asReadonly();

  readonly isSearching = computed(() => this._query() !== '');
  readonly loading = computed(() => this._status() === 'loading');
  readonly failed = computed(() => this._status() === 'error');

  private seq = 0;

  // Успех отдаёт наружу ответ API (странице нужно поправить адрес и фокус); ошибка гасится
  // внутри: статус `error`, записи убраны, `total`/`knownTotal` прежние.
  run<R extends ListPage<T>>(request: ListRequest, source: () => Observable<R>): Observable<R> {
    return defer(() => {
      const token = ++this.seq;
      this._pending.set(request.reason);

      // Прежний список на экране остаётся до ответа; иначе (первая загрузка, ошибка, спиннер)
      // сохранять нечего, и спиннер идёт сразу.
      const delayed = this._status() === 'loaded';
      if (!delayed) this.showSpinner(request.query);

      const answer$ = source().pipe(
        map((response): Outcome<R> => ({ kind: 'ok', response })),
        catchError(() => of<Outcome<R>>({ kind: 'failed' })),
      );
      const spinner$ = delayed
        ? timer(SEARCH_SPINNER_DELAY_MS).pipe(map((): Outcome<R> => ({ kind: 'spinner' })))
        : EMPTY;

      return merge(spinner$, answer$).pipe(
        tap((outcome) => {
          if (outcome.kind === 'spinner') this.showSpinner(request.query);
          else if (outcome.kind === 'ok') this.apply(request.query, outcome.response);
          else this.fail(request.query);
        }),
        // Итог закрывает поток и вместе с ним таймер спиннера (отписка от merge).
        takeWhile((outcome) => outcome.kind === 'spinner', true),
        filter((outcome): outcome is { kind: 'ok'; response: R } => outcome.kind === 'ok'),
        map((outcome) => outcome.response),
        // Отписка (новый запрос, уход со страницы) не оставляет «в пути» навсегда; запрос,
        // вытесненный более новым, чужую отметку не снимает.
        finalize(() => {
          if (token === this.seq) this._pending.set(null);
        }),
      );
    });
  }

  // Полное обнуление: смена категории, уход со страницы. Идущий запрос отменяет подписчик.
  reset(): void {
    this.seq++;
    this._items.set([]);
    this._page.set(1);
    this._total.set(null);
    this._knownTotal.set(null);
    this._query.set('');
    this._status.set('idle');
    this._pending.set(null);
  }

  private showSpinner(query: string): void {
    this.switchQuery(query);
    this._items.set([]);
    this._status.set('loading');
  }

  private fail(query: string): void {
    this.switchQuery(query);
    this._items.set([]);
    this._status.set('error');
  }

  private apply(query: string, response: ListPage<T>): void {
    this._query.set(query);
    this._items.set(response.items);
    this._page.set(response.page);
    this._total.set(response.total);
    this._knownTotal.set(response.total);
    this._status.set('loaded');
  }

  // Другой запрос — другой список: число прежнего к нему не относится.
  private switchQuery(query: string): void {
    if (query !== this._query()) {
      this._query.set(query);
      this._total.set(null);
    }
  }
}
