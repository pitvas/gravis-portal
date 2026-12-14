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
import { Card } from '../../services/cards';
import { focusFirstInvalid } from '../../services/form-focus';

// Лимиты и проверка «не только пробелы» — как в createCardSchema на сервере.
export const CARD_LIMITS = { title: 100, definition: 500, notes: 500 } as const;

@Component({
  selector: 'app-add-card-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
  ],
  templateUrl: './add-card-dialog.html',
  styleUrl: './add-card-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddCardDialog {
  // Диалог открывается и на создание (data отсутствует), и на редактирование.
  private readonly data = inject<Card | null>(MAT_DIALOG_DATA, { optional: true });
  private readonly dialogRef = inject<MatDialogRef<AddCardDialog, Card>>(MatDialogRef);
  private readonly formEl = viewChild<ElementRef<HTMLFormElement>>('formEl');

  readonly isEditMode = this.data !== null;
  readonly limits = CARD_LIMITS;

  readonly form = new FormGroup({
    title: new FormControl(this.data?.title ?? '', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.maxLength(CARD_LIMITS.title),
      ],
    }),
    definition: new FormControl(this.data?.definition ?? '', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.maxLength(CARD_LIMITS.definition),
      ],
    }),
    notes: new FormControl(this.data?.notes ?? '', {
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

  onSubmit(): void {
    if (this.form.invalid) {
      // Кнопка выглядит disabled, но Enter всё равно сюда попадает: показываем,
      // что не так, и ведём пользователя к первому ошибочному полю.
      this.form.markAllAsTouched();
      focusFirstInvalid(this.formEl()?.nativeElement);
      return;
    }
    this.dialogRef.close(this.form.getRawValue());
  }
}
