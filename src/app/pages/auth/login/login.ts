import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  ElementRef,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthCard } from '../../../components/auth-card/auth-card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { focusFirstInvalid } from '../../../services/form-focus';
import { AuthService } from '../../../services/auth';
import { AuthFlowService } from '../../../services/auth-flow';
import { authErrorMessage } from '../../../services/auth-errors';
import { EMAIL_PATTERN } from '../../../services/auth-forms';
import { NotifyService } from '../../../services/notify';
import { PasswordToggle } from '../../../components/password-toggle/password-toggle';

@Component({
  selector: 'app-login',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    AuthCard,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    PasswordToggle,
  ],
  templateUrl: './login.html',
  styleUrl: './login.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Login {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly flows = inject(AuthFlowService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly form = new FormGroup({
    // Подставлен адрес, который вернула «Back» с шага email или успешный сброс пароля.
    email: new FormControl(this.flows.takeLoginEmail(), [
      Validators.required,
      Validators.pattern(EMAIL_PATTERN),
    ]),
    password: new FormControl('', [Validators.required]),
  });

  readonly isSubmitting = signal(false);
  // Ошибка запроса показывается inline (role=alert), а не в snackbar: он исчезает
  // через пару секунд (WCAG 2.2.1) и не связан с формой (3.3.1).
  readonly formError = signal('');
  private readonly formEl = viewChild<ElementRef<HTMLFormElement>>('formEl');

  constructor() {
    // Сессия оборвалась, пока пользователь работал: объясняем, почему он снова на логине.
    // Флаг ставит interceptor (при старте приложения без cookie его нет).
    if (this.authService.sessionExpired()) {
      this.authService.sessionExpired.set(false);
      this.notify.error('Your session has expired. Please sign in again.');
    }
    // Устаревшая ошибка запроса не должна висеть после правки полей.
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.formError.set(''));
  }

  // Введённый адрес уходит на шаг email сброса через сервис, а не через URL.
  onForgotPassword(): void {
    this.flows.reset.draft.set(this.form.controls.email.value ?? '');
  }

  onLogin(): void {
    if (this.isSubmitting()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      focusFirstInvalid(this.formEl()?.nativeElement);
      return;
    }

    const { email, password } = this.form.getRawValue();

    this.formError.set('');
    this.isSubmitting.set(true);

    this.authService
      .login(email ?? '', password ?? '')
      .pipe(
        finalize(() => this.isSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.router.navigate(['/category']);
        },
        error: (err) => {
          // 401 — текст сервера («Invalid credentials»); блокировка и лимиты — по code.
          this.formError.set(
            authErrorMessage(err, err?.error?.error ?? 'Invalid email or password'),
          );
        },
      });
  }
}
