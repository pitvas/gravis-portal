import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  Signal,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MediaMatcher } from '@angular/cdk/layout';
import { DOCUMENT } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { AssistantPanelState } from '../../services/assistant-panel';
import { AssistantContent } from '../assistant-panel/assistant-chat-loader';
import { ConfirmDialog, confirmDialogConfig } from '../confirm-dialog/confirm-dialog';
import { AssistantComposer } from './assistant-composer';
import { AssistantDraft } from './assistant-model';
import { AssistantMessage } from './assistant-message';
import { AssistantEvent, AssistantStore } from './assistant-store';
import { draftTitle, savedText } from './assistant-text';

// Пока список не дальше этого от низа, он считается «у низа»: растущий ответ тянет его за собой.
const BOTTOM_GAP_PX = 48;
const POINTER_COARSE = '(pointer: coarse)';
const GONE_TEXT = 'This category no longer exists. Ask for a new draft.';

// Содержимое панели помощника. Лежит в отдельном чанке: оболочка (`assistant-panel`) грузит его
// динамическим import() при первом открытии и держит, пока жив MainLayout, поэтому закрытие панели
// не прерывает ответ и не стирает переписку. Хранилище (`AssistantStore`) провайдится здесь и
// фокуса, прокрутки и live-региона не знает: всё это — задача этого компонента и его детей.
@Component({
  selector: 'app-assistant-chat',
  imports: [AssistantMessage, AssistantComposer, MatButtonModule, MatIconModule],
  templateUrl: './assistant-chat.html',
  providers: [AssistantStore],
  host: { class: 'flex flex-1 min-h-0 min-w-0 flex-col' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantChat implements AssistantContent {
  protected readonly store = inject(AssistantStore);
  private readonly panel = inject(AssistantPanelState);
  private readonly dialog = inject(MatDialog);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly doc = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly media = inject(MediaMatcher);

  readonly canStartNewChat: Signal<boolean> = computed(() => !this.store.isEmpty());

  protected readonly suggestions = computed(() => {
    const list = ['How does Play work?', 'Create a category with 10 cards'];
    if (this.store.openCategoryId()) list.push('Add 10 more cards here');
    return list;
  });
  protected readonly showJump = signal(false);

  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');
  private readonly content = viewChild.required<ElementRef<HTMLElement>>('content');
  private readonly composer = viewChild.required(AssistantComposer);

  private panelHeading: HTMLElement | null = null;

  // Прокрутка. stick — список «у низа», его надо держать внизу при росте; обновляется прокруткой
  // пользователя и замером после каждого рендера. lastTop — положение, которое возвращаем после
  // повторного открытия: у закрытой панели (на ≥ 1024 она нулевой ширины) вёрстка сжимается, и
  // всё, что браузер сделает с scrollTop за это время, нам не нужно.
  private stick = true;
  private lastTop = 0;
  private wasOpen = false;
  private pendingDraftScroll: number | null = null;
  private readonly jumpRequest = signal(0);
  // Размер списка или его содержимого изменился не из-за ответа (поле выросло, появился счётчик или
  // блок предела, «Show all», удалена строка, сменилось окно). Сигнал будит earlyRead; флаг
  // говорит, что этот проход вызван размером, а не новым содержимым.
  private readonly resizeTick = signal(0);
  private resizePending = false;

  // Любое изменение, которое может сдвинуть низ списка: ход, его состояние, длина текста, части.
  private readonly contentVersion = computed(() => {
    const turns = this.store.turns();
    const last = turns.at(-1);
    if (!last) return `${turns.length}`;
    const parts = last
      .parts()
      .map((part) => (part.kind === 'text' ? `t${part.text.length}` : 'd'))
      .join();
    return `${turns.length}|${last.state()}|${last.error()?.kind ?? ''}|${parts}`;
  });

  constructor() {
    // Высоту списка и содержимого меняет не только ответ: поле ввода растёт, появляются счётчик и
    // блок предела, раскрывается черновик. Держим низ, если список был у низа (stick не трогаем,
    // его обновляют прокрутка и замер после рендера). В закрытой панели не реагируем: на широком окне
    // она нулевой ширины и размеры там — мусор. ResizeObserver нет в jsdom и у очень старых браузеров.
    afterNextRender(
      () => {
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(() => {
          if (!this.panel.open()) return;
          this.resizePending = true;
          this.resizeTick.update((n) => n + 1);
        });
        observer.observe(this.list().nativeElement);
        observer.observe(this.content().nativeElement);
        this.destroyRef.onDestroy(() => observer.disconnect());
      },
      { injector: this.injector },
    );

    this.store.events$.pipe(takeUntilDestroyed()).subscribe((event) => this.onEvent(event));

    // Прокрутка пишется только здесь и только при открытой панели: закрытая панель скрыта, а на
    // широком окне ещё и нулевой ширины, и замер в ней дал бы мусор («не у низа» из-за сжатого
    // текста) и сбил бы положение. Чтение размеров — до записи, замер результата — после.
    afterRenderEffect({
      earlyRead: () => {
        this.contentVersion();
        this.jumpRequest();
        this.resizeTick();
        const resized = this.resizePending;
        this.resizePending = false;
        const open = this.panel.open();
        const reopened = open && !this.wasOpen;
        this.wasOpen = open;
        if (!open) return null;
        const list = this.list().nativeElement;
        // Новый черновик: виден его заголовок (верх блока у верха области), а не низ ответа.
        if (this.pendingDraftScroll !== null) {
          const block = this.host.nativeElement.querySelector<HTMLElement>(
            `#assistant-draft-${this.pendingDraftScroll}`,
          );
          if (block) {
            this.pendingDraftScroll = null;
            const top =
              list.scrollTop + block.getBoundingClientRect().top - list.getBoundingClientRect().top;
            return { top };
          }
        }
        // Размер изменился, а пользователь работает внутри черновика («Show all», удаление строки):
        // список не тянем вниз, иначе читаемые строки уедут. Замер после рендера покажет «Jump to
        // latest», если низ действительно ушёл.
        if (resized && this.doc.activeElement?.closest('app-assistant-draft-card')) return null;
        if (this.stick) return { top: list.scrollHeight };
        return reopened ? { top: this.lastTop } : null;
      },
      write: (target) => {
        const to = target();
        if (to) this.list().nativeElement.scrollTop = to.top;
        return to;
      },
      read: (written) => {
        written();
        if (this.panel.open()) this.measure();
      },
    });
  }

  // --- AssistantContent ------------------------------------------------------------------

  startNewChat(): void {
    if (this.store.isEmpty()) return;
    if (!this.store.hasUnsavedDraft()) {
      this.resetChat();
      return;
    }
    // Фокус вернём сами: у окна restoreFocus выключен, иначе после согласия он перебил бы «цель ввода».
    const trigger = this.doc.activeElement as HTMLElement | null;
    this.dialog
      .open(ConfirmDialog, {
        ...confirmDialogConfig({
          title: 'Start a new chat?',
          message: "The draft isn't saved and will be lost.",
          confirmLabel: 'New chat',
          destructive: false,
        }),
        restoreFocus: false,
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        if (confirmed === true) this.resetChat();
        else trigger?.focus();
      });
  }

  setPanelHeading(heading: HTMLElement): void {
    this.panelHeading = heading;
  }

  focusInputFromHeading(): void {
    if (this.coarse()) return;
    afterNextRender(
      () => {
        if (this.panelHeading && this.doc.activeElement === this.panelHeading) {
          this.composer().focus();
        }
      },
      { injector: this.injector },
    );
  }

  // --- Шаблон ----------------------------------------------------------------------------

  protected ask(text: string): void {
    if (this.store.send(text)) this.focusInputTarget();
  }

  protected onScroll(): void {
    if (this.panel.open()) this.measure();
  }

  protected jumpToLatest(): void {
    this.stick = true;
    this.showJump.set(false);
    this.jumpRequest.update((n) => n + 1);
    // Кнопка исчезает вместе с причиной появления, фокус оставляем в списке.
    afterNextRender(() => this.list().nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  // «Цель ввода»: поле, а на сенсорном экране заголовок панели (иначе клавиатура закрыла бы
  // подсказки и список).
  protected focusInputTarget(): void {
    afterNextRender(
      () => {
        if (this.coarse()) this.panelHeading?.focus();
        else this.composer().focus();
      },
      { injector: this.injector },
    );
  }

  // --- Внутреннее ------------------------------------------------------------------------

  private coarse(): boolean {
    return this.media.matchMedia(POINTER_COARSE).matches;
  }

  private resetChat(): void {
    this.store.newChat();
    this.focusInputTarget();
  }

  private measure(): void {
    const list = this.list().nativeElement;
    const gap = list.scrollHeight - list.scrollTop - list.clientHeight;
    this.stick = gap <= BOTTOM_GAP_PX;
    this.lastTop = list.scrollTop;
    this.showJump.set(!this.stick && !this.store.isEmpty());
  }

  // Объявления — только через постоянный live-регион MainLayout; куски потока в него не идут.
  // Закрытая панель: короткий текст и метка на кнопке шапки (ответ всё равно не прочитать).
  //
  // Порядок в одном ходе с черновиком и текстом. Черновик объявляется сразу, как только он готов
  // (`draftReady`): он приходит раньше завершающего текста. Конец ответа объявляется, только если в
  // ответе был текст; ход, где был один черновик, ничего не добавляет. Так объявления не затирают
  // друг друга и «Draft ready: …» не заменяется пустым «Assistant replied».
  private onEvent(event: AssistantEvent): void {
    const open = this.panel.open();
    switch (event.type) {
      case 'sent':
        this.panel.announce('Assistant is replying');
        // Новое сообщение пользователя — вниз всегда.
        this.stick = true;
        this.showJump.set(false);
        break;
      case 'replyFinished':
        if (!event.text) break;
        this.panel.markUnread();
        this.panel.announce(
          open
            ? `Assistant replied: ${event.text}`
            : 'Assistant replied. Open the assistant to read it.',
        );
        break;
      case 'replyFailed':
        // Текст ошибки объявляет её role="alert"; у закрытой панели остаётся метка.
        this.panel.markUnread();
        break;
      case 'draftReady':
        this.panel.markUnread();
        this.panel.announce(
          open
            ? `Draft ready: ${draftTitle(event.draft)}`
            : 'Draft ready. Open the assistant to review it.',
        );
        this.onDraftReady(event.draft);
        break;
      case 'cardRemoved':
        this.panel.announce(`Card removed, ${event.left} left`);
        break;
      case 'saveStarted':
        this.panel.announce('Creating cards');
        break;
      case 'saveFinished':
        if (event.outcome === 'failed') {
          // Открытая панель: текст ошибки объявляет role="alert" в черновике; закрытую читать некому.
          if (!open) {
            this.panel.markUnread();
            this.panel.announce("Couldn't create the cards. Open the assistant to retry.");
          }
        } else {
          if (!open) this.panel.markUnread();
          this.showResult(
            event.draft,
            event.outcome === 'gone' ? GONE_TEXT : this.savedAnnouncement(event.draft),
          );
        }
        break;
      case 'draftCancelled':
        this.showResult(event.draft, 'Draft cancelled');
        break;
      case 'newChat':
        this.panel.announce('New chat started');
        this.stick = true;
        this.showJump.set(false);
        break;
    }
  }

  private onDraftReady(draft: AssistantDraft): void {
    this.pendingDraftScroll = draft.id;
    // Дальнейший текст ответа пользователя от черновика не уводит.
    this.stick = false;
    // Фокус был в прежнем черновике, а тот теперь «заменён»: ведём на заголовок нового.
    if (this.doc.activeElement?.closest('app-assistant-draft-card')) {
      afterNextRender(
        () =>
          this.host.nativeElement
            .querySelector<HTMLElement>(`#assistant-draft-title-${draft.id}`)
            ?.focus(),
        { injector: this.injector },
      );
    }
  }

  // Итог (сохранено, отменён, категории нет). Фокус он забирает, только если тот был на кнопках
  // черновика или нигде (body): скринридер прочтёт сам блок, объявлять не нужно. Иначе пользователь
  // работает в другом месте (печатает) или панель закрыта: фокус не трогаем, итог объявляем через
  // live-регион. Одно правило для всех итогов: или фокус, или объявление, не оба сразу.
  private showResult(draft: AssistantDraft, text: string): void {
    const active = this.doc.activeElement;
    const card = this.host.nativeElement.querySelector(`#assistant-draft-${draft.id}`);
    const focusMoves =
      this.panel.open() && (!active || active === this.doc.body || !!card?.contains(active));
    if (!focusMoves) {
      this.panel.announce(text);
      return;
    }
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector<HTMLElement>(`#assistant-draft-result-${draft.id}`)
          ?.focus(),
      { injector: this.injector },
    );
  }

  private savedAnnouncement(draft: AssistantDraft): string {
    const saved = draft.saved();
    return saved ? savedText(saved.count, saved.categoryName) : 'Cards added';
  }
}
