import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AuthService } from '../../../services/auth';

function passwordsMatch(control: AbstractControl): ValidationErrors | null {
  const password = control.get('password')?.value;
  const confirm = control.get('confirmPassword')?.value;
  if (password && confirm && password !== confirm) {
    return { passwordsMismatch: true };
  }
  return null;
}

@Component({
  selector: 'app-register-details',
  imports: [
    ReactiveFormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
  ],
  templateUrl: './register-details.html',
  styleUrl: './register-details.scss',
})
export class RegisterDetails {
  private router = inject(Router);
  private snackBar = inject(MatSnackBar);
  authService = inject(AuthService);

  form = new FormGroup(
    {
      firstName: new FormControl('', [Validators.required, Validators.maxLength(50)]),
      lastName: new FormControl('', [Validators.required, Validators.maxLength(50)]),
      password: new FormControl('', [Validators.required, Validators.minLength(8)]),
      confirmPassword: new FormControl('', [Validators.required]),
    },
    { validators: passwordsMatch },
  );

  isSubmitting = signal(false);

  constructor() {
    if (!this.authService.pendingEmail()) {
      this.router.navigate(['/auth/register/email']);
    }
  }

  onFinish(): void {
    if (this.form.invalid) return;

    const { firstName, lastName, password } = this.form.value;
    this.isSubmitting.set(true);
    this.authService
      .register({
        firstName: firstName || '',
        lastName: lastName || '',
        password: password || '',
      })
      .subscribe({
        next: () => {
          this.isSubmitting.set(false);
          this.snackBar.open('Account created successfully', 'Close', { duration: 3000 });
          this.router.navigate(['/category']);
        },
        error: (err) => {
          this.isSubmitting.set(false);
          const message = err?.error?.error ?? 'Failed to create account';
          this.snackBar.open(message, 'Close', { duration: 3000 });
        },
      });
  }
}
