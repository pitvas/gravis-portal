import { computed, signal } from '@angular/core';
import { Observable, Subscription } from 'rxjs';
import { LoadStatus } from './load-status';

// Спиннер поиска не раньше этой паузы, мс (как у .dialog-saving-overlay): на быстром
// ответе список не схлопывается в спиннер и обратно.
export const SEARCH_SPINNER_DELAY_MS = 200;

// Состояние поиска одного списка; общее для CategoryService и CardsService (логика с таймером,
// отменой и защитой от устаревших ответов одна и та же, различается только запрос).
//
// Зафиксированный запрос (`query`) меняется не при вызове `run`, а когда на экране есть что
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

  private latestId = 0;
  private sub?: Subscription;
  private timer?: ReturnType<typeof setTimeout>;

  // Пустой запрос — очистка: полный список возвращается без обращения к API.
  run(query: string, source: () => Observable<Record<string, T>>): void {
    this.cancel();
    if (!query) {
      this.fix('', {}, 'idle');
      return;
    }
    const id = this.latestId;
    this.pending.set(true);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.fix(query, {}, 'loading', false);
    }, SEARCH_SPINNER_DELAY_MS);
    this.sub = source().subscribe({
      next: (data) => {
        if (id === this.latestId) this.settle(query, data, 'loaded');
      },
      error: () => {
        if (id === this.latestId) this.settle(query, {}, 'error');
      },
    });
  }

  // Отменяет запрос и таймер и сбрасывает состояние (уход со страницы, смена категории).
  reset(): void {
    this.cancel();
    this.fix('', {}, 'idle');
  }

  private settle(query: string, data: Record<string, T>, status: LoadStatus): void {
    this.clearTimer();
    this.fix(query, data, status);
  }

  private fix(query: string, data: Record<string, T>, status: LoadStatus, pending = false): void {
    this.query.set(query);
    this.found.set(data);
    this.status.set(status);
    this.pending.set(pending);
  }

  private cancel(): void {
    this.latestId++;
    this.sub?.unsubscribe();
    this.sub = undefined;
    this.clearTimer();
    this.pending.set(false);
  }

  private clearTimer(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }
}
