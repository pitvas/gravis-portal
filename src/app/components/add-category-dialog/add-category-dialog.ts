import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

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

  readonly isEditMode = this.data !== null;

  readonly nameControl = new FormControl(this.data?.name ?? '', Validators.required);

  // Валидность через сигнал, а не ручной пересчёт по (input) — см. AddCardDialog.
  private readonly status = toSignal(this.nameControl.statusChanges, {
    initialValue: this.nameControl.status,
  });

  readonly isValid = computed(() => this.status() === 'VALID');
}
