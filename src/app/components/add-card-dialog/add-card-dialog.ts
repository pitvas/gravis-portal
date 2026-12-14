import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Card } from '../../services/cards';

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

  readonly isEditMode = this.data !== null;

  readonly form = new FormGroup({
    title: new FormControl(this.data?.title ?? '', Validators.required),
    definition: new FormControl(this.data?.definition ?? '', Validators.required),
    notes: new FormControl(this.data?.notes ?? ''),
  });

  // Состояние формы отражаем сигналами, а не ручным пересчётом по (input):
  // так значение и валидность обновляются при любом изменении контрола,
  // включая программное, и не зависят от того, всплыло ли DOM-событие.
  private readonly status = toSignal(this.form.statusChanges, { initialValue: this.form.status });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });

  readonly isValid = computed(() => this.status() === 'VALID');

  // computed кэширует результат — объект не пересоздаётся на каждой проверке
  // изменений, как это делал прежний геттер.
  readonly result = computed<Card>(() => {
    const v = this.value();
    return {
      title: v.title ?? '',
      definition: v.definition ?? '',
      notes: v.notes ?? '',
    };
  });
}
