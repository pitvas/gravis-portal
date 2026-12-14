import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  ElementRef,
  viewChild,
} from '@angular/core';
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
import { ErrorStateMatcher } from '@angular/material/core';
import { finalize } from 'rxjs';
import { focusFirstInvalid } from '../../../services/form-focus';
import { AuthService } from '../../../services/auth';

function passwordsMatch(control: AbstractControl): ValidationErrors | null {
  const password = control.get('password')?.value;
  const confirm = control.get('confirmPassword')?.value;
  if (password && confirm && password !== confirm) {
    return { passwordsMismatch: true };
  }
  return null;
}

// Валидатор passwordsMatch висит на группе, а mat-form-field показывает ошибку только
// когда невалиден сам контрол. Матчер на confirmPassword учитывает и ошибку группы:
// тогда поле получает aria-invalid и видимый mat-error. Выбран вместо валидатора на
// контроле: не нужно пересчитывать confirmPassword при каждом изменении password.
export const confirmPasswordMatcher: ErrorStateMatcher = {
  isErrorState: (control, form) => {
    const shown = !!(control?.touched || form?.submitted);
    return shown && !!(control?.invalid || control?.parent?.hasError('passwordsMismatch'));
  },
};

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

  readonly confirmMatcher = confirmPasswordMatcher;
  readonly isSubmitting = signal(false);
  // Inline-ошибка (role=alert): snackbar на 3 с не соответствует WCAG 2.2.1/3.3.1.
  readonly formError = signal('');
  private readonly formEl = viewChild<ElementRef<HTMLFormElement>>('formEl');

  constructor() {
    // Устаревшая ошибка запроса не должна висеть после правки полей.
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.formError.set(''));
  }

  onFinish(): void {
    if (this.isSubmitting()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      focusFirstInvalid(this.formEl()?.nativeElement);
      return;
    }

    const { firstName, lastName, password } = this.form.getRawValue();
    this.formError.set('');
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
          this.snackBar.open('Account created successfully', 'Close', { duration: 5000 });
          this.router.navigate(['/category']);
        },
        error: (err) => {
          // Токен одноразовый/с TTL: после этой ошибки он бесполезен, подтверждаем заново.
          if (err?.status === 400 && err?.error?.error === 'Email not verified') {
            this.authService.verificationToken.set(null);
            this.authService.emailVerified.set(false);
            // Уходим на другую страницу — inline-область пропадёт, поэтому snackbar,
            // но без автозакрытия (WCAG 2.2.1).
            this.snackBar.open('Verification expired, please confirm your email again', 'Close');
            this.router.navigate(['/auth/register/email']);
            return;
          }
          this.formError.set(err?.error?.error ?? 'Failed to create account');
        },
      });
  }
}
