import { Component, inject, OnInit, signal } from '@angular/core';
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
})
export class AddCardDialog implements OnInit {
  data = inject<Card | null>(MAT_DIALOG_DATA, { optional: true });

  form = new FormGroup({
    title: new FormControl('', Validators.required),
    definition: new FormControl('', Validators.required),
    notes: new FormControl(''),
  });

  isEditMode = signal(false);
  isValid = signal(false);

  ngOnInit(): void {
    if (this.data) {
      this.isEditMode.set(true);
      this.form.patchValue(this.data);
      this.isValid.set(this.form.valid);
    }
  }

  onInput(): void {
    this.isValid.set(this.form.valid);
  }

  get result() {
    return {
      title: this.form.value.title || '',
      definition: this.form.value.definition || '',
      notes: this.form.value.notes || '',
    };
  }
}
