import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { focusFirstInvalid } from '../../services/form-focus';

// Лимит и проверка «не только пробелы» — как на сервере (createCategoryValidator:
// trim, 1–100): так ошибка видна в форме, а не общим snackbar после запроса.
export const CATEGORY_NAME_MAX = 100;

@Component({
  selector: 'app-add-category-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
  ],
  templateUrl: './add-category-dialog.html',
  styleUrl: './add-category-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddCategoryDialog {
  // Диалог открывается и на создание (data отсутствует), и на переименование.
  private readonly data = inject<{ name: string } | null>(MAT_DIALOG_DATA, { optional: true });
  private readonly dialogRef = inject<MatDialogRef<AddCategoryDialog, string>>(MatDialogRef);
  private readonly formEl = viewChild<ElementRef<HTMLFormElement>>('formEl');

  readonly isEditMode = this.data !== null;
  readonly nameMax = CATEGORY_NAME_MAX;

  readonly form = new FormGroup({
    name: new FormControl(this.data?.name ?? '', {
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

  onSubmit(): void {
    if (this.form.invalid) {
      // Кнопка выглядит disabled, но Enter всё равно сюда попадает: показываем,
      // что не так, и ведём пользователя к первому ошибочному полю.
      this.form.markAllAsTouched();
      focusFirstInvalid(this.formEl()?.nativeElement);
      return;
    }
    this.dialogRef.close(this.form.getRawValue().name);
  }
}
