import { Component, inject, OnInit, signal } from '@angular/core';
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
})
export class AddCategoryDialog implements OnInit {
  data = inject<{ name: string } | null>(MAT_DIALOG_DATA, { optional: true });

  nameControl = new FormControl('', Validators.required);
  isEditMode = signal(false);
  isValid = signal(false);

  ngOnInit(): void {
    if (this.data) {
      this.isEditMode.set(true);
      this.nameControl.setValue(this.data.name);
      this.isValid.set(this.nameControl.valid);
    }
  }

  onInput(): void {
    this.isValid.set(this.nameControl.valid);
  }
}
