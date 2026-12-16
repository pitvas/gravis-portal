import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  Type,
  ViewContainerRef,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import {
  Subject,
  catchError,
  defer,
  exhaustMap,
  filter,
  map,
  merge,
  of,
  startWith,
  take,
  takeWhile,
  timer,
} from 'rxjs';
import { AssistantPanelState } from '../../services/assistant-panel';
import { LoadStatus } from '../../services/load-status';
import { ASSISTANT_CHAT_LOADER, AssistantContent } from './assistant-chat-loader';

// id оболочки: на него указывает aria-controls кнопки в шапке. Оболочка в DOM всегда.
export const ASSISTANT_PANEL_ID = 'assistant-panel';

// Спиннер загрузки чанка показываем не сразу, чтобы быстрая загрузка не мигала (как у списков).
const SPINNER_DELAY_MS = 200;

type ChunkStep =
  { kind: 'loading' } | { kind: 'spinner' } | { kind: 'done'; type: Type<AssistantContent> | null };

// Оболочка панели помощника: шапка с заголовком и закрытием, режимы по ширине, затемнение,
// ловушка фокуса, ленивая загрузка содержимого. Состояние (открыта ли) — в AssistantPanelState;
// закрывает панель не она, а MainLayout (ему же возвращать фокус на кнопку шапки): оболочка лишь
// сообщает `closed`. Содержимое (чат) живёт, пока жива оболочка, в том числе при закрытой панели:
// чат не должен терять переписку и прерывать ответ.
@Component({
  selector: 'app-assistant-panel',
  imports: [A11yModule, MatButtonModule, MatProgressSpinnerModule],
  host: { class: 'contents', '(document:keydown.escape)': 'onEscape($event)' },
  templateUrl: './assistant-panel.html',
  styleUrl: './assistant-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantPanel {
  protected readonly state = inject(AssistantPanelState);
  private readonly loader = inject(ASSISTANT_CHAT_LOADER);
  private readonly injector = inject(Injector);

  // Режим «поверх»: модальная, с затемнением и ловушкой фокуса. Определяет MainLayout по ширине окна.
  readonly overlay = input(false);
  readonly closed = output<void>();

  protected readonly panelId = ASSISTANT_PANEL_ID;
  protected readonly status = signal<LoadStatus>('idle');
  protected readonly spinnerShown = signal(false);
  // Созданный чат: из него шапка берёт «New chat», а оболочка — фокус при открытии. Пока чанк не
  // загружен, null, и кнопки «New chat» нет.
  protected readonly content = signal<AssistantContent | null>(null);

  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly aside = viewChild.required<ElementRef<HTMLElement>>('aside');
  // Место чата: компонент создаётся один раз и живёт в контейнере, пока жива оболочка.
  private readonly chatHost = viewChild.required('chatHost', { read: ViewContainerRef });
  private readonly retry$ = new Subject<void>();

  constructor() {
    // Режим «поверх» нужен чату (ссылка «Open category»), а он оболочку не знает: отдаём через состояние.
    effect(() => this.state.overlay.set(this.overlay()));

    // При открытии фокус уходит на заголовок: скринридер называет диалог. Оболочка есть и до
    // загрузки чанка, поэтому фокус не ждёт содержимого. Когда чат уже загружен (повторное открытие),
    // он сам переносит фокус с заголовка на поле; при первом открытии это делает applyStep.
    effect(() => {
      if (this.state.open()) {
        afterNextRender(
          () => {
            this.heading().nativeElement.focus();
            this.content()?.focusInputFromHeading();
          },
          { injector: this.injector },
        );
      }
    });

    // Чанк грузится при ПЕРВОМ открытии и по Retry. exhaustMap: пока идёт загрузка, повторные
    // триггеры игнорируются. Это чтение, но отменять его уходом незачем: после загрузки чат
    // нужен MainLayout, а не странице.
    merge(toObservable(this.state.open).pipe(filter(Boolean), take(1)), this.retry$)
      .pipe(
        exhaustMap(() => this.loadChunk()),
        takeUntilDestroyed(),
      )
      .subscribe((step) => this.applyStep(step));
  }

  protected onRetry(): void {
    // Кнопка исчезнет вместе с плашкой ошибки: фокус заранее уходит в оболочку, а не в body.
    this.heading().nativeElement.focus();
    this.retry$.next();
  }

  // Esc закрывает верхний слой. Поверх фокус всегда в панели (ловушка), поэтому слушаем документ;
  // в режиме сдвига — только когда Esc пришёл изнутри панели: страница рядом живёт своей жизнью.
  // Уже обработанный вложенным слоем (меню, диалог) Esc не трогаем.
  protected onEscape(event: Event): void {
    if (!this.state.open() || event.defaultPrevented) return;
    const inside = this.aside().nativeElement.contains(event.target as Node | null);
    if (this.overlay() || inside) this.closed.emit();
  }

  private loadChunk() {
    return merge(
      timer(SPINNER_DELAY_MS).pipe(map((): ChunkStep => ({ kind: 'spinner' }))),
      defer(() => this.loader()).pipe(
        map((type): ChunkStep => ({ kind: 'done', type })),
        catchError(() => of<ChunkStep>({ kind: 'done', type: null })),
      ),
    ).pipe(
      startWith<ChunkStep>({ kind: 'loading' }),
      takeWhile((step) => step.kind !== 'done', true),
    );
  }

  private applyStep(step: ChunkStep): void {
    if (step.kind === 'loading') {
      this.status.set('loading');
      this.spinnerShown.set(false);
    } else if (step.kind === 'spinner') {
      this.spinnerShown.set(true);
    } else if (step.type) {
      // createComponent вместо NgComponentOutlet: так в initial-чанк не тянется код директивы.
      const chat = this.chatHost().createComponent(step.type).instance;
      chat.setPanelHeading(this.heading().nativeElement);
      this.content.set(chat);
      this.status.set('loaded');
      // Первое открытие: чанк пришёл, пока фокус на заголовке, — дальше фокус ведёт чат.
      if (this.state.open()) chat.focusInputFromHeading();
    } else {
      this.status.set('error');
    }
  }
}
