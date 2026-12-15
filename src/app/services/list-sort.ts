import { Signal, signal } from '@angular/core';
import { SortOrder } from './list-page';

export const SORT_ORDERS: readonly SortOrder[] = ['newest', 'title-asc', 'title-desc'];

export const CATEGORIES_SORT_KEY = 'gravis.sort.categories';
export const CARDS_SORT_KEY = 'gravis.sort.cards';

export function isSortOrder(value: unknown): value is SortOrder {
  return SORT_ORDERS.includes(value as SortOrder);
}

// Запоминаемый порядок одного списка. Хранилище — только удобство: мусор в нём, запрещённое
// или бросающее хранилище (приватный режим, квота) не ошибка, порядок тогда живёт в памяти
// до перезагрузки.
export class ListSort {
  private readonly current = signal<SortOrder>('newest');
  readonly order: Signal<SortOrder> = this.current.asReadonly();

  constructor(private readonly storageKey: string) {
    try {
      const stored = localStorage.getItem(storageKey);
      if (isSortOrder(stored)) this.current.set(stored);
    } catch {
      // Хранилище недоступно: остаётся «Newest first».
    }
  }

  set(order: SortOrder): void {
    this.current.set(order);
    try {
      localStorage.setItem(this.storageKey, order);
    } catch {
      // Не записалось: выбор действует до перезагрузки.
    }
  }
}
