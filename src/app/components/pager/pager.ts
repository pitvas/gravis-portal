import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

// Слот ряда номеров: номер страницы или многоточие (docs/specs/lists.md, «Переключатель страниц»).
export type PageSlot = number | 'gap';

// Не больше 7 слотов, чтобы ширина ряда не менялась при смене страницы; многоточие скрывает
// минимум две страницы, один номер им не заменяется.
export function pageSlots(current: number, pages: number): PageSlot[] {
  if (pages <= 7) {
    return Array.from({ length: pages }, (_, i) => i + 1);
  }
  if (current <= 4) {
    return [1, 2, 3, 4, 5, 'gap', pages];
  }
  if (current >= pages - 3) {
    return [1, 'gap', pages - 4, pages - 3, pages - 2, pages - 1, pages];
  }
  return [1, 'gap', current - 1, current, current + 1, 'gap', pages];
}

interface SlotView {
  // Ключ для `track`: номер остаётся тем же узлом при смене `page`, и фокус на нём не теряется.
  key: string;
  page: number | null;
}

// Переключатель страниц под списком. Без Material (не MatPaginator): как и поле поиска, часть
// раскладки страницы. Два ряда в DOM, переключаются CSS: скрытый (`display: none`) скринридер не видит.
@Component({
  selector: 'app-pager',
  imports: [NgTemplateOutlet],
  templateUrl: './pager.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Pager {
  readonly page = input.required<number>();
  readonly pages = input.required<number>();
  readonly pageChange = output<number>();

  readonly visible = computed(() => this.pages() >= 2);
  readonly atStart = computed(() => this.page() <= 1);
  readonly atEnd = computed(() => this.page() >= this.pages());

  readonly slots = computed<SlotView[]>(() =>
    pageSlots(this.page(), this.pages()).map((slot, i) =>
      slot === 'gap'
        ? { key: i < 3 ? 'gap-start' : 'gap-end', page: null }
        : { key: `p${slot}`, page: slot },
    ),
  );

  // Единая точка для стрелок и номеров: край и текущая страница ничего не отдают.
  go(target: number): void {
    if (target < 1 || target > this.pages() || target === this.page()) return;
    this.pageChange.emit(target);
  }
}
