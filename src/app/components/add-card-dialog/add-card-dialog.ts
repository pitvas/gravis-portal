import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  DestroyRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { EMPTY, Observable, Subject, catchError, exhaustMap, map } from 'rxjs';
import { Card } from '../../services/cards';
import { DEMO_FULL_TEXT, isDemoFull } from '../../services/demo';
import { focusFirstInvalid } from '../../services/form-focus';

// Лимиты и проверка «не только пробелы» — как в createCardSchema на сервере.
export const CARD_LIMITS = { title: 100, definition: 500, notes: 500 } as const;

// Сохраняет сам диалог: страница передаёт функцию записи, диалог закрывается только
// после успешного ответа, а при ошибке остаётся открытым с введённым текстом.
// Режим правки определяется по наличию `card`.
export interface AddCardDialogData {
  card?: Card;
  save: (card: Card) => Observable<unknown>;
}

@Component({
  selector: 'app-add-card-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './add-card-dialog.html',
  styleUrl: './add-card-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddCardDialog {
  private readonly data = inject<AddCardDialogData>(MAT_DIALOG_DATA);
  private readonly destroyRef = inject(DestroyRef);
  private destroyed = false;
  private readonly dialogRef = inject<MatDialogRef<AddCardDialog, Card>>(MatDialogRef);
  private readonly formEl = viewChild<ElementRef<HTMLFormElement>>('formEl');

  readonly isEditMode = this.data.card !== undefined;
  readonly limits = CARD_LIMITS;

  readonly form = new FormGroup({
    title: new FormControl(this.data.card?.title ?? '', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.maxLength(CARD_LIMITS.title),
      ],
    }),
    definition: new FormControl(this.data.card?.definition ?? '', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.maxLength(CARD_LIMITS.definition),
      ],
    }),
    notes: new FormControl(this.data.card?.notes ?? '', {
      nonNullable: true,
      validators: [Validators.maxLength(CARD_LIMITS.notes)],
    }),
  });

  // Состояние формы отражаем сигналами, а не ручным пересчётом по (input):
  // так значение и валидность обновляются при любом изменении контрола,
  // включая программное, и не зависят от того, всплыло ли DOM-событие.
  private readonly status = toSignal(this.form.statusChanges, { initialValue: this.form.status });
  private readonly value = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  readonly isValid = computed(() => this.status() === 'VALID');
  readonly titleLength = computed(() => (this.value().title ?? '').length);
  readonly definitionLength = computed(() => (this.value().definition ?? '').length);
  readonly notesLength = computed(() => (this.value().notes ?? '').length);

  readonly isSaving = signal(false);
  // Ошибка записи — inline (role=alert), а не snackbar: ввод пользователя остаётся
  // на месте, а сообщение не пропадает по таймеру (WCAG 2.2.1, 3.3.1).
  readonly saveError = signal('');

  // Триггер записи: submit кладёт сюда карточку, дальше работает один конвейер из конструктора.
  private readonly submit$ = new Subject<Card>();

  constructor() {
    this.destroyRef.onDestroy(() => (this.destroyed = true));
    // takeUntilDestroyed стоит ДО exhaustMap: закрытый диалог больше не принимает новых
    // отправок, но уже отправленная запись доезжает (отписка внутреннего запроса обрывает
    // xhr). Стор и snackbar обновляет сама функция save на странице, поэтому колбэк subscribe ниже
    // обязан проверять destroyed. exhaustMap заодно гасит повторный submit, пока запрос летит;
    // catchError на внутреннем запросе освобождает конвейер для повторной попытки.
    this.submit$
      .pipe(
        takeUntilDestroyed(),
        exhaustMap((card) =>
          this.data.save(card).pipe(
            map(() => card),
            catchError((err) => {
              this.onSaveFailed(err);
              return EMPTY;
            }),
          ),
        ),
      )
      .subscribe((saved) => {
        if (!this.destroyed) this.dialogRef.close(saved);
      });
    // Устаревшая ошибка не должна висеть после правки поля.
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.saveError.set(''));
  }

  onSubmit(): void {
    if (this.isSaving()) return;
    if (this.form.invalid) {
      // Кнопка выглядит disabled, но Enter всё равно сюда попадает: показываем,
      // что не так, и ведём пользователя к первому ошибочному полю.
      this.form.markAllAsTouched();
      focusFirstInvalid(this.formEl()?.nativeElement);
      return;
    }
    const card = this.form.getRawValue();
    this.saveError.set('');
    this.isSaving.set(true);
    // Esc и клик по фону не должны закрыть диалог, пока запрос летит.
    this.dialogRef.disableClose = true;
    this.submit$.next(card);
  }

  private onSaveFailed(err: unknown): void {
    if (this.destroyed) return;
    this.isSaving.set(false);
    this.dialogRef.disableClose = false;
    this.saveError.set(
      isDemoFull(err)
        ? DEMO_FULL_TEXT
        : `Failed to ${this.isEditMode ? 'update' : 'add'} card. Please try again.`,
    );
  }
}
