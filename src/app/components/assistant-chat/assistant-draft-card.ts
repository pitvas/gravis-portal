import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { AssistantPanelState } from '../../services/assistant-panel';
import { DraftRow, AssistantDraft } from './assistant-model';
import { AssistantStore } from './assistant-store';
import {
  DRAFT_VISIBLE_ROWS,
  createLabel,
  draftTitle,
  retryCreateLabel,
  savedText,
} from './assistant-text';

// Черновик карточек в чате и его итоги. Один компонент на всё, что видно на месте черновика:
// список с кнопками, сохранение, ошибка сохранения и итоговые строки (сохранено, отменён, заменён,
// категории нет). Фокус после итога переносит чат (он видит, где фокус был): здесь у блоков есть
// только id и tabindex="-1".
@Component({
  selector: 'app-assistant-draft-card',
  imports: [MatButtonModule, MatIconModule, MatProgressSpinnerModule, RouterLink],
  templateUrl: './assistant-draft-card.html',
  host: { class: 'block min-w-0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantDraftCard {
  readonly draft = input.required<AssistantDraft>();

  protected readonly store = inject(AssistantStore);
  private readonly panel = inject(AssistantPanelState);
  private readonly injector = inject(Injector);

  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly removeButtons = viewChildren<ElementRef<HTMLElement>>('removeButton');

  protected readonly expanded = signal(false);

  protected readonly title = computed(() => draftTitle(this.draft()));
  protected readonly rows = computed(() => this.draft().cards());
  protected readonly collapsible = computed(() => this.rows().length > DRAFT_VISIBLE_ROWS);
  protected readonly visibleRows = computed(() =>
    this.collapsible() && !this.expanded() ? this.rows().slice(0, DRAFT_VISIBLE_ROWS) : this.rows(),
  );
  // Одна кнопка Create → Creating… → Retry: имя меняется вместе с видом (видимое «Retry» короткое,
  // имя говорит, что именно повторяется).
  protected readonly primaryLabel = computed(() =>
    this.draft().state() === 'saveFailed'
      ? retryCreateLabel(this.draft().count())
      : createLabel(this.draft().count()),
  );

  protected readonly cardId = computed(() => `assistant-draft-${this.draft().id}`);
  protected readonly titleId = computed(() => `assistant-draft-title-${this.draft().id}`);
  protected readonly listId = computed(() => `assistant-draft-list-${this.draft().id}`);
  protected readonly resultId = computed(() => `assistant-draft-result-${this.draft().id}`);

  protected savedLine(count: number, name: string): string {
    return savedText(count, name);
  }

  protected remove(row: DraftRow): void {
    const draft = this.draft();
    if (!draft.editable()) return;
    const index = this.visibleRows().findIndex((item) => item.key === row.key);
    this.store.removeCard(draft, row.key);
    // Фокус — на «Remove» строки, занявшей место удалённой, у последней — на предыдущей; если строк
    // не осталось — на заголовок.
    afterNextRender(
      () => {
        const buttons = this.removeButtons();
        if (!buttons.length) this.heading()?.nativeElement.focus();
        else buttons[Math.min(index, buttons.length - 1)].nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  protected toggle(): void {
    if (this.expanded()) {
      this.expanded.set(false);
      return;
    }
    this.expanded.set(true);
    // На кнопке остаться нельзя: пользователь идёт читать новые строки.
    afterNextRender(() => this.removeButtons()[DRAFT_VISIBLE_ROWS]?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  protected cancel(): void {
    this.store.cancelDraft(this.draft());
  }

  // Create и Retry — один вызов: хранилище само отсекает повторное нажатие во время сохранения.
  protected save(): void {
    this.store.saveDraft(this.draft());
  }

  // Поверх страницы панель закрывается: иначе она закрывает страницу, на которую ведёт ссылка, а
  // главное — main под ней inert и фокус страницы туда не дойдёт. Фокус уйдёт на h1 по правилу
  // маршрута, а не на кнопку шапки: закрываем состояние напрямую, минуя MainLayout.closeAssistant.
  // При сдвиге панель остаётся открытой.
  protected openCategory(): void {
    if (this.panel.overlay()) this.panel.close();
  }
}
