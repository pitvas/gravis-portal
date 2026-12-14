import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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
import { finalize } from 'rxjs';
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
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterDetails {
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  readonly form = new FormGroup(
    {
      firstName: new FormControl('', [Validators.required, Validators.maxLength(50)]),
      lastName: new FormControl('', [Validators.required, Validators.maxLength(50)]),
      password: new FormControl('', [Validators.required, Validators.minLength(8)]),
      confirmPassword: new FormControl('', [Validators.required]),
    },
    { validators: passwordsMatch },
  );

  readonly isSubmitting = signal(false);

  onFinish(): void {
    if (this.form.invalid) return;

    const { firstName, lastName, password } = this.form.getRawValue();
    this.isSubmitting.set(true);
    this.authService
      .register({
        firstName: firstName ?? '',
        lastName: lastName ?? '',
        password: password ?? '',
      })
      .pipe(
        finalize(() => this.isSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.snackBar.open('Account created successfully', 'Close', { duration: 3000 });
          this.router.navigate(['/category']);
        },
        error: (err) => {
          // Токен одноразовый/с TTL: после этой ошибки он бесполезен, подтверждаем заново.
          if (err?.status === 400 && err?.error?.error === 'Email not verified') {
            this.authService.verificationToken.set(null);
            this.authService.emailVerified.set(false);
            this.snackBar.open('Verification expired, please confirm your email again', 'Close', {
              duration: 4000,
            });
            this.router.navigate(['/auth/register/email']);
            return;
          }
          const message = err?.error?.error ?? 'Failed to create account';
          this.snackBar.open(message, 'Close', { duration: 3000 });
        },
      });
  }
}
