// Общий контракт списков со страницами (docs/specs/lists.md): категории и карточки.

export const PAGE_SIZE = 12;

// Значения — параметр `sort` API. У категорий «title» означает `name`.
export type SortOrder = 'newest' | 'title-asc' | 'title-desc';

// Ответ API на запрос с `page`. `page` — номер отданной страницы: если запрошенной уже нет,
// API отдаёт последнюю существующую.
export interface ListPage<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}
