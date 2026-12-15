import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, filter } from 'rxjs';
import { SearchService } from '../../services/search';

// Пауза после последней буквы, мс (спека search.md).
const DEBOUNCE_MS = 300;

// Один компонент на оба места поиска. `header` — живой поиск: запрос уходит через
// DEBOUNCE_MS после ввода или сразу по Enter. `drawer` — отправка: набранный текст ничего не
// шлёт, запрос применяют кнопка Search или Enter (меню закрывает список, результатов при
// вводе всё равно не видно). Без Material: Header общий с AuthLayout, и тяжёлое
// попало бы на страницы входа.
@Component({
  selector: 'app-search-field',
  templateUrl: './search-field.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchField {
  private readonly search = inject(SearchService);

  readonly variant = input<'header' | 'drawer'>('header');
  // Открыт ли drawer. Закрытие сбрасывает неотправленный текст к применённому запросу.
  readonly open = input(true);
  // Запрос применён кнопкой или Enter (drawer закрывает меню по этому событию).
  readonly submitted = output<void>();

  private readonly inputEl = viewChild.required<ElementRef<HTMLInputElement>>('field');

  readonly label = this.search.label;
  readonly isDrawer = computed(() => this.variant() === 'drawer');
  // Черновик: что в поле. Применённый запрос — в SearchService.
  readonly draft = signal('');

  // Идёт композиция: submit формы и пауза ввода в это время ничего не применяют.
  private composing = false;

  // Каждый ввод кладёт сюда epoch страницы на момент ввода. Паузу ничто не отменяет: по её
  // концу применяется ТЕКУЩИЙ черновик. После Esc, «Clear» или стирания текста он пуст или
  // уже равен запросу, а запись равного значения в signal ничего не меняет.
  // distinctUntilChanged сюда не добавлять: он сравнивает с прошлым значением потока, а не с
  // применённым запросом, и повторный ввод того же слова после Esc перестал бы искать.
  private readonly typed$ = new Subject<number>();

  constructor() {
    this.typed$
      .pipe(
        debounceTime(DEBOUNCE_MS),
        // Черновик не покрывает два случая: страницу уже сменили, но effect ниже ещё не
        // отработал (epoch устарел), и незаконченную IME-композицию.
        filter((epoch) => epoch === this.search.epoch() && !this.composing),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.search.apply(this.draft()));

    // Запрос поменяли снаружи («Clear» в строке, сброс при переходе): тянем черновик за
    // ним. Не трогаем, если он и так равен запросу после trim: иначе набираемый пробел
    // в конце слова исчезал бы на ходу.
    effect(() => {
      const query = this.search.query();
      untracked(() => {
        if (this.draft().trim() !== query) this.draft.set(query);
      });
    });

    // Вход на страницу: черновик = запрос, так что отложенная пауза применит то же самое.
    // Введённое на /category не должно применяться на /category/:id/cards.
    effect(() => {
      this.search.epoch();
      untracked(() => this.draft.set(this.search.query()));
    });

    // Закрытие drawer сбрасывает неотправленный текст.
    effect(() => {
      if (this.open()) return;
      untracked(() => this.draft.set(this.search.query()));
    });
  }

  onInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.draft.set(value);
    // Во время IME-композиции (китайский, японский, корейский) в поле промежуточный текст:
    // обновляем только черновик, а запрос запускает compositionend. У обычного Event
    // поля isComposing нет.
    this.composing = (event as InputEvent).isComposing ?? false;
    if (this.composing) return;
    this.schedule();
  }

  onCompositionStart(): void {
    this.composing = true;
  }

  onCompositionEnd(event: Event): void {
    this.composing = false;
    const value = (event.target as HTMLInputElement).value;
    this.draft.set(value);
    this.schedule();
  }

  private schedule(): void {
    if (this.isDrawer()) return;
    const trimmed = this.draft().trim();
    if (!trimmed) {
      // Пустое поле — очистка без паузы.
      this.search.clear();
      return;
    }
    if (trimmed === this.search.query()) return;
    this.typed$.next(this.search.epoch());
  }

  // Enter, которым выбирают вариант IME, запрос не применяет (в Safari keydown после
  // compositionend приходит с isComposing=false, но keyCode 229).
  private isImeKey(event: Event): boolean {
    const e = event as KeyboardEvent;
    return e.isComposing || e.keyCode === 229;
  }

  onEnter(event: Event): void {
    if (this.isImeKey(event)) return;
    // В шапке формы без submit-кнопки: гасим неявную отправку, применяем сами.
    // В drawer Enter доходит до submit формы.
    if (this.isDrawer()) return;
    event.preventDefault();
    this.apply();
  }

  onSubmit(event: Event): void {
    event.preventDefault();
    if (this.composing) return;
    this.apply();
    if (this.isDrawer()) this.submitted.emit();
  }

  onEscape(event: Event): void {
    // type="search" в Chrome сам очищает поле по Esc: гасим это и решаем сами.
    event.preventDefault();
    // В drawer Esc закрывает меню (слушает Sidebar) и запрос не меняет.
    if (this.isDrawer() || !this.draft()) return;
    this.clear();
  }

  onClear(): void {
    this.clear();
    // Кнопка исчезает вместе с текстом: фокус возвращаем в поле, а не теряем в body.
    this.inputEl().nativeElement.focus();
  }

  private apply(): void {
    this.search.apply(this.draft());
  }

  private clear(): void {
    this.draft.set('');
    this.search.clear();
  }
}
