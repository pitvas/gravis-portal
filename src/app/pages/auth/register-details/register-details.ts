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
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { finalize } from 'rxjs';
import { focusFirstInvalid } from '../../../services/form-focus';
import { AuthService } from '../../../services/auth';
import { AuthFlowService, FLOWS } from '../../../services/auth-flow';
import {
  apiErrorCode,
  authErrorMessage,
  passwordPolicyMessage,
} from '../../../services/auth-errors';
import {
  confirmPasswordMatcher,
  newPasswordValidators,
  notBlank,
  passwordsMatch,
} from '../../../services/auth-forms';
import { NotifyService } from '../../../services/notify';
import { PasswordToggle } from '../../../components/password-toggle/password-toggle';

@Component({
  selector: 'app-register-details',
  imports: [
    ReactiveFormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    PasswordToggle,
  ],
  templateUrl: './register-details.html',
  styleUrl: './register-details.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterDetails {
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  private readonly authService = inject(AuthService);
  private readonly flows = inject(AuthFlowService);
  private readonly destroyRef = inject(DestroyRef);

  readonly form = new FormGroup(
    {
      // required нужен Material для звёздочки (он ищет именно Validators.required), notBlank —
      // чтобы имя из одних пробелов не проходило (API его после trim отклонит).
      firstName: new FormControl('', [Validators.required, notBlank, Validators.maxLength(50)]),
      lastName: new FormControl('', [Validators.required, notBlank, Validators.maxLength(50)]),
      password: new FormControl('', newPasswordValidators),
      confirmPassword: new FormControl('', [Validators.required]),
    },
    { validators: passwordsMatch },
  );

  // Адрес подтверждённого флоу: скрытое поле username для менеджера паролей.
  readonly email = this.flows.register.email;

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

  // Подтверждение email теряется вместе с введёнными данными: код уже использован, назад
  // на verify не возвращаемся. Адрес остаётся в поле email шага регистрации.
  onBack(): void {
    if (this.isSubmitting()) return;
    this.flows.register.token.set(null);
    this.flows.register.draft.set(this.flows.register.email());
    this.router.navigate([FLOWS.register.email]);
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
          this.notify.success('Account created successfully');
          this.router.navigate(['/category']);
        },
        error: (err) => {
          // Токен одноразовый/с TTL: после этой ошибки он бесполезен, подтверждаем заново.
          if (apiErrorCode(err) === 'EMAIL_NOT_VERIFIED') {
            this.flows.register.token.set(null);
            // Уходим на другую страницу — inline-область пропадёт, поэтому snackbar;
            // error() не закрывается сам (WCAG 2.2.1).
            this.notify.error('Verification expired, please confirm your email again');
            this.router.navigate([FLOWS.register.email]);
            return;
          }
          // Слабый пароль — ошибка поля: причина рядом с ним, фокус в нём, шаг не покидаем.
          const policy = passwordPolicyMessage(err);
          if (policy) {
            const password = this.form.controls.password;
            password.setErrors({ passwordPolicy: policy });
            password.markAsTouched();
            this.passwordInput()?.nativeElement.focus();
            return;
          }
          // 409 (гонка двух регистраций одного адреса) несёт понятный текст сервера.
          const fallback =
            err?.status === 409 && err?.error?.error ? err.error.error : 'Failed to create account';
          this.formError.set(authErrorMessage(err, fallback));
        },
      });
  }
}
