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
import { DEMO_FULL_TEXT, isDemoFull } from '../../services/demo';
import { focusFirstInvalid } from '../../services/form-focus';

// Лимит и проверка «не только пробелы» — как на сервере (createCategoryValidator:
// trim, 1–100): так ошибка видна в форме, а не общим snackbar после запроса.
export const CATEGORY_NAME_MAX = 100;

// Сохраняет сам диалог: страница передаёт функцию записи, диалог закрывается только
// после успешного ответа, а при ошибке остаётся открытым с введённым текстом.
// Режим правки определяется по наличию `name`.
export interface AddCategoryDialogData {
  name?: string;
  save: (name: string) => Observable<unknown>;
}

@Component({
  selector: 'app-add-category-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './add-category-dialog.html',
  styleUrl: './add-category-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddCategoryDialog {
  private readonly data = inject<AddCategoryDialogData>(MAT_DIALOG_DATA);
  private readonly destroyRef = inject(DestroyRef);
  private destroyed = false;
  private readonly dialogRef = inject<MatDialogRef<AddCategoryDialog, string>>(MatDialogRef);
  private readonly formEl = viewChild<ElementRef<HTMLFormElement>>('formEl');

  readonly isEditMode = this.data.name !== undefined;
  readonly nameMax = CATEGORY_NAME_MAX;

  readonly form = new FormGroup({
    name: new FormControl(this.data.name ?? '', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.maxLength(this.nameMax),
      ],
    }),
  });

  // Состояние формы — сигналами: так вид обновляется и при программном изменении
  // контрола (OnPush), а не только по DOM-событиям.
  private readonly status = toSignal(this.form.statusChanges, { initialValue: this.form.status });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });

  readonly isValid = computed(() => this.status() === 'VALID');
  readonly nameLength = computed(() => (this.value().name ?? '').length);

  readonly isSaving = signal(false);
  // Ошибка записи — inline (role=alert), а не snackbar: ввод пользователя остаётся
  // на месте, а сообщение не пропадает по таймеру (WCAG 2.2.1, 3.3.1).
  readonly saveError = signal('');

  // Триггер записи: submit кладёт сюда имя, дальше работает один конвейер из конструктора.
  private readonly submit$ = new Subject<string>();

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
        exhaustMap((name) =>
          this.data.save(name).pipe(
            map(() => name),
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
    const name = this.form.getRawValue().name;
    this.saveError.set('');
    this.isSaving.set(true);
    // Esc и клик по фону не должны закрыть диалог, пока запрос летит.
    this.dialogRef.disableClose = true;
    this.submit$.next(name);
  }

  private onSaveFailed(err: unknown): void {
    if (this.destroyed) return;
    this.isSaving.set(false);
    this.dialogRef.disableClose = false;
    this.saveError.set(
      isDemoFull(err)
        ? DEMO_FULL_TEXT
        : `Failed to ${this.isEditMode ? 'update' : 'add'} category. Please try again.`,
    );
  }
}
