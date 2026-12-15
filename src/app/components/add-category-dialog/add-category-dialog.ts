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
import { Observable } from 'rxjs';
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

  constructor() {
    this.destroyRef.onDestroy(() => (this.destroyed = true));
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
    // Без takeUntilDestroyed: отписка от HttpClient обрывает запрос (xhr.abort), а
    // запись уже отправлена — она должна доехать, даже если диалог успели закрыть
    // (Back браузера, уход с MainLayout). Стор и snackbar обновляет сама функция save на странице.
    this.data.save(name).subscribe({
      next: () => {
        if (this.destroyed) return;
        this.dialogRef.close(name);
      },
      error: () => {
        if (this.destroyed) return;
        this.isSaving.set(false);
        this.dialogRef.disableClose = false;
        this.saveError.set(
          `Failed to ${this.isEditMode ? 'update' : 'add'} category. Please try again.`,
        );
      },
    });
  }
}
