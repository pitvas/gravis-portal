import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { finalize } from 'rxjs';
import { focusFirstInvalid } from '../../../services/form-focus';
import {
  apiErrorCode,
  authErrorMessage,
  passwordPolicyMessage,
} from '../../../services/auth-errors';
import { AuthFlowService, FLOWS } from '../../../services/auth-flow';
import {
  confirmPasswordMatcher,
  newPasswordValidators,
  passwordsMatch,
} from '../../../services/auth-forms';
import { NotifyService } from '../../../services/notify';
import { PasswordToggle } from '../../../components/password-toggle/password-toggle';

// Последний шаг сброса: новый пароль под resetToken, полученным на шаге verify.
@Component({
  selector: 'app-reset-password',
  imports: [
    ReactiveFormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    PasswordToggle,
  ],
  templateUrl: './reset-password.html',
  styleUrl: './reset-password.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResetPassword {
  private readonly router = inject(Router);
  private readonly flows = inject(AuthFlowService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  // Адрес уже подтверждён кодом, раскрытия аккаунта нет.
  readonly email = this.flows.reset.email;

  readonly form = new FormGroup(
    {
      password: new FormControl('', newPasswordValidators),
      confirmPassword: new FormControl('', [Validators.required]),
    },
    { validators: passwordsMatch },
  );

  readonly confirmMatcher = confirmPasswordMatcher;
  readonly isSubmitting = signal(false);
  // Inline-ошибка (role=alert): snackbar на 3 с не соответствует WCAG 2.2.1/3.3.1.
  readonly formError = signal('');
  private readonly formEl = viewChild<ElementRef<HTMLFormElement>>('formEl');
  private readonly passwordInput = viewChild<ElementRef<HTMLInputElement>>('passwordInput');

  constructor() {
    // Устаревшая ошибка запроса не должна висеть после правки полей.
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.formError.set(''));
  }

  // Токен сбрасывается: к шагу пароля без нового кода вернуться нельзя.
  onBack(): void {
    if (this.isSubmitting()) return;
    this.flows.reset.token.set(null);
    this.flows.reset.draft.set(this.flows.reset.email());
    this.router.navigate([FLOWS.reset.email]);
  }

  onSubmit(): void {
    if (this.isSubmitting()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      focusFirstInvalid(this.formEl()?.nativeElement);
      return;
    }

    this.formError.set('');
    this.isSubmitting.set(true);
    this.flows
      .resetPassword(this.form.controls.password.value ?? '')
      .pipe(
        finalize(() => this.isSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          // Автоматического входа нет: пароль подтверждается обычным входом со всеми проверками.
          this.notify.success('Password changed. Sign in with your new password');
          this.router.navigate(['/auth/login']);
        },
        error: (err) => {
          if (apiErrorCode(err) === 'RESET_TOKEN_INVALID') {
            // Токен погашен или истёк: уходим на другую страницу, поэтому snackbar.
            this.flows.reset.token.set(null);
            this.notify.error('Reset expired, please request a new code');
            this.router.navigate([FLOWS.reset.email]);
            return;
          }
          // Токен при отказе политикой не потрачен: пользователь правит пароль и отправляет снова.
          const policy = passwordPolicyMessage(err);
          if (policy) {
            const password = this.form.controls.password;
            password.setErrors({ passwordPolicy: policy });
            password.markAsTouched();
            this.passwordInput()?.nativeElement.focus();
            return;
          }
          this.formError.set(authErrorMessage(err, 'Failed to change password'));
        },
      });
  }
}
