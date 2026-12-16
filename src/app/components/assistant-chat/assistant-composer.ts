import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TextFieldModule } from '@angular/cdk/text-field';
import { DOCUMENT } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AssistantPanelState } from '../../services/assistant-panel';
import { MESSAGE_MAX_LENGTH, AssistantStore } from './assistant-store';
import { clampMessage } from './assistant-text';

// Счётчик символов показываем, когда до предела остаётся сотня.
const COUNTER_FROM = 900;
// «N messages left» — когда сообщений осталось не больше этого.
const LEFT_FROM = 5;
const SHORTENED = `Message shortened to ${MESSAGE_MAX_LENGTH} characters`;

// Нижняя зона панели: поле ввода, Send/Stop, строка о данных, остаток сообщений. Когда сообщений
// больше нельзя, вместо поля — предложение начать новый чат (одинаково для предела в 30 сообщений и
// для 413: причину различает только хранилище, блок один).
@Component({
  selector: 'app-assistant-composer',
  imports: [MatButtonModule, MatProgressSpinnerModule, TextFieldModule],
  templateUrl: './assistant-composer.html',
  styleUrl: './assistant-composer.scss',
  host: { class: 'block shrink-0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantComposer {
  /** Сообщение ушло: чат переносит фокус в «цель ввода». */
  readonly submitted = output<void>();
  /** «New chat» в блоке предела. */
  readonly newChatRequested = output<void>();

  protected readonly store = inject(AssistantStore);
  private readonly panel = inject(AssistantPanelState);
  private readonly injector = inject(Injector);
  private readonly doc = inject(DOCUMENT);
  private readonly root = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly max = MESSAGE_MAX_LENGTH;
  protected readonly text = signal('');
  protected readonly length = computed(() => this.text().length);
  protected readonly showCounter = computed(() => this.length() >= COUNTER_FROM);
  protected readonly canSend = computed(() => this.text().trim().length > 0);
  // Пока идёт последний ответ, поле и Stop остаются: предел показываем, когда ход закончен.
  protected readonly showLimit = computed(() => this.store.full() && !this.store.busy());
  protected readonly leftText = computed(() => {
    const left = this.store.remaining();
    if (left < 1 || left > LEFT_FROM) return '';
    return `${left} ${left === 1 ? 'message' : 'messages'} left in this chat`;
  });

  private readonly field = viewChild<ElementRef<HTMLTextAreaElement>>('field');
  // read: ElementRef — на кнопке Material ссылка без него отдаёт экземпляр MatButton.
  private readonly limitButton = viewChild('limitButton', { read: ElementRef });
  private limitShown = false;

  constructor() {
    // Предел наступил, пока фокус был в нижней зоне (поле, Send/Stop): поле исчезнет вместе с
    // фокусом, поэтому он уходит на «New chat» заменившего блока. Эффект компонента выполняется до
    // обновления его шаблона, то есть фокус ещё на старом элементе. Если пользователь был в другом
    // месте, его не трогаем.
    effect(() => {
      const shown = this.showLimit();
      untracked(() => {
        if (shown && !this.limitShown && this.root.nativeElement.contains(this.doc.activeElement)) {
          afterNextRender(() => this.limitButton()?.nativeElement.focus(), {
            injector: this.injector,
          });
        }
        this.limitShown = shown;
      });
    });
  }

  /** Фокус в поле (или на «New chat» блока предела, если поля нет). */
  focus(): void {
    (this.field() ?? this.limitButton())?.nativeElement.focus();
  }

  // Нажатие на отступ обёртки (не на саму textarea) переводит фокус в поле; preventDefault
  // удерживает фокус от ухода на body.
  protected onFieldBoxPointerDown(event: PointerEvent): void {
    const field = this.field()?.nativeElement;
    if (!field || event.target === field) return;
    event.preventDefault();
    field.focus();
  }

  protected onInput(event: Event): void {
    const field = event.target as HTMLTextAreaElement;
    // maxlength режет ввод сам; это страховка для вставки и IME, которые его обходят.
    const value = clampMessage(field.value, this.max);
    if (value !== field.value) {
      field.value = value;
      this.panel.announce(SHORTENED);
    }
    this.text.set(value);
  }

  // Браузер молча обрезает вставку по maxlength: сообщаем об этом сами.
  protected onPaste(event: Event): void {
    const field = event.target as HTMLTextAreaElement;
    const pasted = (event as ClipboardEvent).clipboardData?.getData('text') ?? '';
    const incoming = pasted.replace(/\r\n?/g, '\n').length;
    const selected = field.selectionEnd - field.selectionStart;
    if (field.value.length - selected + incoming > this.max) this.panel.announce(SHORTENED);
  }

  protected onEnter(event: Event): void {
    const key = event as KeyboardEvent;
    // Shift+Enter — перенос строки; Enter, которым подтверждается IME-ввод, не отправляет
    // (229 — «клавиша обрабатывается IME» у браузеров, где isComposing уже false).
    if (key.shiftKey || key.isComposing || key.keyCode === 229) return;
    key.preventDefault();
    // Пока идёт ответ, Send заменён на Stop: Enter ничего не делает, набирать можно.
    if (!this.store.busy()) this.submit();
  }

  protected onAction(): void {
    if (this.store.busy()) this.store.stop();
    else this.submit();
  }

  private submit(): void {
    const value = this.text();
    if (!value.trim()) return;
    // Не ушло (чат полон, идёт ответ) — текст остаётся в поле.
    if (!this.store.send(value)) return;
    this.text.set('');
    this.submitted.emit();
  }
}
