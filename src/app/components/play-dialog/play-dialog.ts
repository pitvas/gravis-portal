import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import {
  Observable,
  Subject,
  catchError,
  defaultIfEmpty,
  map,
  merge,
  of,
  startWith,
  switchMap,
  take,
  takeWhile,
  tap,
  timer,
} from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Card } from '../../services/cards';
import { LoadStatus } from '../../services/load-status';

// Играть можно только когда набралось достаточно карточек. Константа живёт здесь,
// а не на странице: страница уже импортирует диалог, обратный импорт был бы циклом.
export const MIN_CARDS_TO_PLAY = 10;
// Спиннер появляется не сразу, чтобы быстрый ответ не мигал.
const SPINNER_DELAY_MS = 200;

export interface PlayDialogData {
  // Загрузку набора передаёт страница, подписывается диалог: закрытие отменяет запрос.
  load: () => Observable<Card[]>;
  reversed: boolean;
  quiz: boolean;
}

interface Answer {
  card: Card;
  userAnswer: string;
  correct: boolean;
}

// Итог одной загрузки; SPINNER — «ответа нет уже SPINNER_DELAY_MS».
type LoadEvent = { kind: 'spinner' } | { kind: 'loaded'; cards: Card[] } | { kind: 'error' };

interface ConfettiPiece {
  x: number;
  y: number;
  rot: number;
  delay: number;
  color: string;
}

const CONFETTI_COLORS = ['#7c3aed', '#22c55e', '#f59e0b', '#ef4444', '#3b82f6'];
const CONFETTI_COUNT = 25;

function shuffle(cards: readonly Card[]): Card[] {
  const arr = [...cards];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function generateConfetti(): ConfettiPiece[] {
  return Array.from({ length: CONFETTI_COUNT }, (_, i) => ({
    x: Math.random() * 200 - 100,
    y: Math.random() * -150 - 20,
    rot: Math.random() * 720 - 360,
    delay: i * 0.04,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  }));
}

@Component({
  selector: 'app-play-dialog',
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './play-dialog.html',
  styleUrl: './play-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlayDialog {
  private readonly data = inject<PlayDialogData>(MAT_DIALOG_DATA);
  private readonly injector = inject(Injector);
  private readonly answerInput = viewChild<ElementRef<HTMLInputElement>>('answerInput');
  private readonly resultsTitle = viewChild<ElementRef<HTMLElement>>('resultsTitle');
  private readonly flipCard = viewChild<ElementRef<HTMLElement>>('flipCard');
  private readonly closeButton = viewChild('closeButton', { read: ElementRef<HTMLElement> });
  private readonly stateBody = viewChild<ElementRef<HTMLElement>>('stateBody');
  private readonly reload$ = new Subject<void>();

  // Режим задаётся при открытии и больше не меняется — обычные поля, не сигналы.
  readonly reversed = this.data.reversed;
  readonly quiz = this.data.quiz;

  // Всё, что читает шаблон и что меняется, — сигналы: приложение работает
  // zoneless, и мутация обычного массива не гарантирует перерисовку.
  readonly cards = signal<readonly Card[]>([]);
  readonly loadStatus = signal<LoadStatus>('loading');
  readonly showSpinner = signal(false);
  readonly currentIndex = signal(0);
  readonly isFlipped = signal(false);
  readonly skipTransition = signal(false);
  readonly userInput = signal('');
  readonly checked = signal(false);
  readonly showSuccess = signal(false);
  readonly showFail = signal(false);
  readonly correctCount = signal(0);
  readonly wrongCount = signal(0);
  readonly showResults = signal(false);
  readonly answers = signal<readonly Answer[]>([]);
  readonly confetti = signal<readonly ConfettiPiece[]>([]);
  // Текст для live-области: итог проверки или новая видимая сторона карточки.
  readonly announcement = signal('');

  // Пустой список карточек экран играть не даёт (Play заблокирован до 10 штук),
  // но computed всё равно не должен падать на undefined.
  readonly minCards = MIN_CARDS_TO_PLAY;
  readonly tooFew = computed(
    () => this.loadStatus() === 'loaded' && this.cards().length < MIN_CARDS_TO_PLAY,
  );
  readonly playable = computed(() => this.loadStatus() === 'loaded' && !this.tooFew());
  readonly tooFewText = computed(() => {
    const n = this.cards().length;
    const have = n === 0 ? 'no cards' : `only ${n} ${n === 1 ? 'card' : 'cards'}`;
    return `This category has ${have}. Add at least ${MIN_CARDS_TO_PLAY} cards to play.`;
  });

  readonly currentCard = computed<Card | undefined>(() => this.cards()[this.currentIndex()]);
  readonly frontText = computed(() => this.faceText(this.reversed));
  readonly backText = computed(() => this.faceText(!this.reversed));
  readonly isFirst = computed(() => this.currentIndex() === 0);
  readonly isLast = computed(() => this.currentIndex() === this.cards().length - 1);
  readonly counter = computed(() => `${this.currentIndex() + 1} / ${this.cards().length}`);

  constructor() {
    // Одна загрузка при открытии и по каждому Retry; прежний запрос switchMap отменяет,
    // закрытие окна — takeUntilDestroyed. Ошибка гасится внутри, конвейер живёт дальше.
    this.reload$
      .pipe(
        startWith(undefined),
        tap(() => this.beginLoad()),
        switchMap(() => this.loadSet()),
        takeUntilDestroyed(),
      )
      .subscribe((event) => this.onLoadEvent(event));

    // Первое сообщение ставим после первого рендера: текст, уже лежавший в live-области
    // при её появлении, скринридеры не объявляют.
    afterNextRender(
      () => {
        if (this.loadStatus() === 'loading') this.announcement.set('Loading cards');
      },
      { injector: this.injector },
    );
  }

  retryLoad(): void {
    // Retry исчезнет при переходе в загрузку — фокус уходит на тело окна, не в body.
    this.focusAfterRender(() => this.stateBody()?.nativeElement);
    this.announcement.set('Loading cards');
    this.reload$.next();
  }

  flip(): void {
    if (!this.quiz) {
      this.isFlipped.update((v) => !v);
      this.announcement.set(this.isFlipped() ? this.backText() : this.frontText());
    }
  }

  check(): void {
    const card = this.currentCard();
    if (!card) return;

    const userAnswer = this.userInput().trim();
    const correct = userAnswer.toLowerCase() === card.title.trim().toLowerCase();

    this.checked.set(true);
    this.answers.update((prev) => [...prev, { card, userAnswer, correct }]);

    if (correct) {
      this.confetti.set(generateConfetti());
      this.showSuccess.set(true);
      this.correctCount.update((c) => c + 1);
      this.announcement.set('Correct');
    } else {
      this.showFail.set(true);
      this.wrongCount.update((c) => c + 1);
      this.announcement.set(`Wrong. Correct answer: ${card.title}`);
    }
    // Кнопка Check уничтожается при смене состояния — возвращаем фокус в поле.
    this.focusAfterRender(() => this.answerInput()?.nativeElement);
  }

  finish(): void {
    this.showResults.set(true);
    this.announcement.set('');
    this.focusAfterRender(() => this.resultsTitle()?.nativeElement);
  }

  // Enter: до проверки — Check (если ввод не пуст), после — Next или Finish.
  onEnter(event: Event): void {
    event.preventDefault();
    if (!this.checked()) {
      if (this.userInput().trim()) this.check();
    } else if (this.isLast()) {
      this.finish();
    } else {
      this.next();
    }
  }

  retry(): void {
    this.cards.update((prev) => shuffle(prev));
    this.currentIndex.set(0);
    this.correctCount.set(0);
    this.wrongCount.set(0);
    this.answers.set([]);
    this.showResults.set(false);
    this.resetQuizState();
    this.announceCard();
    this.focusAfterRender(() => this.answerInput()?.nativeElement);
  }

  next(): void {
    if (!this.isLast()) {
      this.moveTo(this.currentIndex() + 1);
      if (this.quiz) this.focusAfterRender(() => this.answerInput()?.nativeElement);
    }
  }

  back(): void {
    if (!this.isFirst()) {
      this.moveTo(this.currentIndex() - 1);
    }
  }

  onInput(event: Event): void {
    this.userInput.set((event.target as HTMLInputElement).value);
  }

  private beginLoad(): void {
    this.loadStatus.set('loading');
    this.showSpinner.set(false);
  }

  private loadSet(): Observable<LoadEvent> {
    const result$ = this.data.load().pipe(
      take(1),
      map((cards): LoadEvent => ({ kind: 'loaded', cards })),
      defaultIfEmpty({ kind: 'error' } as LoadEvent),
      catchError(() => of<LoadEvent>({ kind: 'error' })),
    );
    const spinner$ = timer(SPINNER_DELAY_MS).pipe(map((): LoadEvent => ({ kind: 'spinner' })));
    // Ответ завершает поток вместе с таймером спиннера (takeWhile с inclusive).
    return merge(spinner$, result$).pipe(takeWhile((e) => e.kind === 'spinner', true));
  }

  private onLoadEvent(event: LoadEvent): void {
    if (event.kind === 'spinner') {
      this.showSpinner.set(true);
      return;
    }
    this.showSpinner.set(false);
    if (event.kind === 'error') {
      this.loadStatus.set('error');
      this.announcement.set('Could not load cards');
      return;
    }
    // Куда был фокус, решаем до рендера: тело окна при смене состояния уничтожается.
    const active = document.activeElement;
    const moveFocus =
      active === this.closeButton()?.nativeElement || active === this.stateBody()?.nativeElement;
    this.cards.set(shuffle(event.cards));
    this.currentIndex.set(0);
    this.loadStatus.set('loaded');
    if (this.tooFew()) {
      this.announcement.set(this.tooFewText());
      return;
    }
    this.announcement.set(`${event.cards.length} cards loaded`);
    if (moveFocus) {
      this.focusAfterRender(() =>
        this.quiz ? this.answerInput()?.nativeElement : this.flipCard()?.nativeElement,
      );
    }
  }

  // Новая карточка объявляется «N / total: текст»: иначе смена карточки молчит.
  private announceCard(): void {
    const card = this.currentCard();
    if (!card) return;
    const text = this.quiz ? card.definition : this.frontText();
    this.announcement.set(`${this.counter()}: ${text}`);
  }

  // Фокус ставим после рендера: целевой элемент мог только что появиться.
  private focusAfterRender(target: () => HTMLElement | undefined): void {
    afterNextRender(() => target()?.focus(), { injector: this.injector });
  }

  private faceText(useDefinition: boolean): string {
    const card = this.currentCard();
    if (!card) return '';
    return useDefinition ? card.definition : card.title;
  }

  // Карточка переворачивается обратно мгновенно (skipTransition), иначе при
  // переходе к следующей видно, как крутится ещё старая сторона.
  private moveTo(index: number): void {
    this.resetQuizState();
    this.skipTransition.set(true);
    this.isFlipped.set(false);
    this.currentIndex.set(index);
    this.announceCard();
    setTimeout(() => this.skipTransition.set(false));
  }

  private resetQuizState(): void {
    this.userInput.set('');
    this.checked.set(false);
    this.showSuccess.set(false);
    this.showFail.set(false);
    this.announcement.set('');
  }
}
