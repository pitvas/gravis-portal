import { computed, signal } from '@angular/core';
import {
  EMPTY,
  Observable,
  catchError,
  defer,
  finalize,
  ignoreElements,
  map,
  merge,
  of,
  takeWhile,
  tap,
  timer,
} from 'rxjs';
import { LoadStatus } from './load-status';

// Спиннер поиска не раньше этой паузы, мс (как у .dialog-saving-overlay): на быстром
// ответе список не схлопывается в спиннер и обратно.
export const SEARCH_SPINNER_DELAY_MS = 200;

// Итог одного запроса поиска; SPINNER — «ответа нет уже SEARCH_SPINNER_DELAY_MS».
type Outcome<T> =
  { kind: 'spinner' } | { kind: 'done'; status: 'loaded' | 'error'; data: Record<string, T> };

// Состояние поиска одного списка; общее для CategoryService и CardsService (логика с паузой
// спиннера и защитой от устаревших ответов одна и та же, различается только запрос).
// Запуск — `run()`: холодный Observable, подписывается страница, а отмену прежнего запроса
// делает её switchMap.
//
// Зафиксированный запрос (`query`) меняется не при подписке на `run`, а когда на экране есть что
// показать: по ответу, по ошибке или через SEARCH_SPINNER_DELAY_MS (тогда — спиннер).
// До этого экран остаётся прежним, и текст «No … match "{query}"» не покажет новый запрос
// рядом со старым результатом. `pending` — запрос в пути, без задержки: он нужен
// live-региону, иначе два одинаковых итога подряд не объявились бы.
export class SearchState<T> {
  readonly query = signal('');
  readonly found = signal<Record<string, T>>({});
  private readonly status = signal<LoadStatus>('idle');
  readonly pending = signal(false);

  readonly isSearching = computed(() => this.query() !== '');
  readonly loading = computed(() => this.status() === 'loading');
  readonly failed = computed(() => this.status() === 'error');

  // Пустой запрос — очистка: полный список возвращается без обращения к API.
  run(query: string, source: () => Observable<Record<string, T>>): Observable<never> {
    return defer(() => {
      if (!query) {
        this.fix('', {}, 'idle');
        return EMPTY;
      }
      this.pending.set(true);
      const answer$ = source().pipe(
        map((data): Outcome<T> => ({ kind: 'done', status: 'loaded', data })),
        catchError(() => of<Outcome<T>>({ kind: 'done', status: 'error', data: {} })),
      );
      const spinner$ = timer(SEARCH_SPINNER_DELAY_MS).pipe(
        map((): Outcome<T> => ({ kind: 'spinner' })),
      );
      return merge(spinner$, answer$).pipe(
        tap((outcome) => {
          if (outcome.kind === 'spinner') this.fix(query, {}, 'loading');
          else this.fix(query, outcome.data, outcome.status);
        }),
        // Итог закрывает поток и вместе с ним таймер спиннера (отписка от merge).
        takeWhile((outcome) => outcome.kind === 'spinner', true),
        // Отписка (новый запрос, уход со страницы) не оставляет «в пути» навсегда.
        finalize(() => this.pending.set(false)),
        ignoreElements(),
      );
    });
  }

  // Сбрасывает состояние: уход со страницы, смена категории. Идущий запрос отменяет подписчик.
  reset(): void {
    this.fix('', {}, 'idle');
  }

  private fix(query: string, data: Record<string, T>, status: LoadStatus, pending = false): void {
    this.query.set(query);
    this.found.set(data);
    this.status.set(status);
    this.pending.set(pending);
  }
}
