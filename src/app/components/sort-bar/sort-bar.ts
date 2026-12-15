import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { SortOrder } from '../../services/list-page';

const ORDERS: readonly SortOrder[] = ['newest', 'title-asc', 'title-desc'];

// Строка над списком: число записей слева, выбор порядка справа (docs/specs/lists.md). Показывать
// ли строку целиком (первая загрузка, `total` 0), решает страница. Без Material, как поле поиска.
@Component({
  selector: 'app-sort-bar',
  templateUrl: './sort-bar.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SortBar {
  private readonly injector = inject(Injector);

  // null — число пока неизвестно: текст пуст, место в строке остаётся.
  readonly total = input.required<number | null>();
  // Показывать ли выбор порядка (страница передаёт `total` ≥ 2 по последнему известному).
  readonly sortable = input.required<boolean>();
  readonly unit = input.required<'category' | 'card'>();
  // Активный поиск: «7 found» вместо «7 cards» (короче, строка не переносится на 320 px).
  readonly searching = input(false);
  readonly order = input.required<SortOrder>();
  readonly orderChange = output<SortOrder>();

  private readonly select = viewChild<ElementRef<HTMLSelectElement>>('select');

  readonly countText = computed(() => {
    const total = this.total();
    if (total === null) return '';
    if (this.searching()) return `${total} found`;
    if (this.unit() === 'card') return `${total} ${total === 1 ? 'card' : 'cards'}`;
    return `${total} ${total === 1 ? 'category' : 'categories'}`;
  });

  onChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (!ORDERS.includes(value as SortOrder)) return;
    this.orderChange.emit(value as SortOrder);
    // Значение select всегда отражает вход `order`: если страница порядок не приняла, возвращаем
    // прежний. Проверка после отрисовки, чтобы принятый порядок не мигал старым значением.
    afterNextRender(
      () => {
        const el = this.select()?.nativeElement;
        if (el && el.value !== this.order()) el.value = this.order();
      },
      { injector: this.injector },
    );
  }
}
