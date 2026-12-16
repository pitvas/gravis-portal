import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ASSISTANT_DEMO_LIMIT_TEXT } from '../../services/demo';
import { AssistantDraftCard } from './assistant-draft-card';
import { AssistantTurn } from './assistant-model';
import { AssistantStore } from './assistant-store';
import { retryAfterText } from './assistant-text';
import { ReplyBlock, parseReplyText } from './reply-text';

// Один ход: сообщение пользователя и всё, что ответил помощник (текст, черновики, ожидание, ошибка).
// Текст ответа выводится только интерполяцией: разметкой он стать не может.
@Component({
  selector: 'app-assistant-message',
  imports: [AssistantDraftCard, MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  templateUrl: './assistant-message.html',
  host: { class: 'block min-w-0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantMessage {
  readonly turn = input.required<AssistantTurn>();
  // «Retry» нажат: чат переносит фокус в «цель ввода» (кнопка к этому моменту исчезает).
  readonly retried = output<void>();

  private readonly store = inject(AssistantStore);
  protected readonly demoLimitText = ASSISTANT_DEMO_LIMIT_TEXT;

  // «Retry» только у последнего хода с ошибкой ответа; у прежних остаётся текст без кнопки.
  protected readonly canRetry = computed(() => this.store.retryTurn() === this.turn());
  protected readonly limitText = computed(() => {
    const error = this.turn().error();
    return error?.kind === 'limit' ? retryAfterText(error.retryAfterSec) : '';
  });

  protected blocks(text: string): ReplyBlock[] {
    return parseReplyText(text);
  }

  protected retry(): void {
    this.store.retry();
    this.retried.emit();
  }
}
