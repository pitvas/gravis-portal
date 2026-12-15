import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { EMPTY, Subject, catchError, exhaustMap } from 'rxjs';
import { authErrorMessage, apiErrorCode, passwordPolicyMessage } from '../../services/auth-errors';
import {
  confirmPasswordMatcher,
  newPasswordValidators,
  passwordsMatch,
} from '../../services/auth-forms';
import { AuthService } from '../../services/auth';
import { focusFirstInvalid } from '../../services/form-focus';
import { NotifyService } from '../../services/notify';
import { PasswordToggle } from '../password-toggle/password-toggle';

// Тексты диалога, отличающиеся от общей таблицы auth-errors (login говорит «reset your password»,
// а из аккаунта пароль сбросить нельзя: сначала нужно выйти).
const ERROR_OVERRIDES: Readonly<Record<string, string>> = {
  LOGIN_LOCKED: 'Too many failed attempts. Try again {wait}.',
  PASSWORD_DISABLED:
    'Sign-in is disabled after too many failed attempts. Sign out and reset your password to continue.',
};

const FAILED_MESSAGE = 'Failed to change password. Please try again.';
const SUCCESS_MESSAGE = 'Password changed. Other devices were signed out';

// Диалог смены пароля залогиненного пользователя (docs/specs/auth.md, «Смена пароля: меню и
// диалог»). Запрос делает сам диалог: он закрывается только после успешного ответа, а при
// ошибке остаётся открытым с введённым. Значения полей живут только в форме: ни в сигналах,
// ни в хранилищах, ни в данных диалога.
@Component({
  selector: 'app-change-password-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatProgressSpinnerModule,
    PasswordToggle,
  ],
  templateUrl: './change-password-dialog.html',
  styleUrl: './change-password-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChangePasswordDialog {
  private readonly auth = inject(AuthService);
  private readonly notify = inject(NotifyService);
  private readonly dialogRef = inject<MatDialogRef<ChangePasswordDialog, boolean>>(MatDialogRef);
  private readonly destroyRef = inject(DestroyRef);
  private destroyed = false;

  private readonly formEl = viewChild<ElementRef<HTMLFormElement>>('formEl');
  private readonly currentInput = viewChild<ElementRef<HTMLInputElement>>('currentInput');
  private readonly newInput = viewChild<ElementRef<HTMLInputElement>>('newInput');

  // Для скрытого поля username: менеджер паролей привязывает пароль к аккаунту по нему.
  readonly email = computed(() => this.auth.currentUser()?.email ?? '');

  readonly form = new FormGroup(
    {
      currentPassword: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required],
      }),
      password: new FormControl('', { nonNullable: true, validators: newPasswordValidators }),
      confirmPassword: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required],
      }),
    },
    { validators: passwordsMatch },
  );
  readonly confirmMatcher = confirmPasswordMatcher;

  // Состояние формы — сигналом, чтобы кнопка обновлялась и при setErrors/программных
  // изменениях (OnPush), а не только по DOM-событиям.
  private readonly status = toSignal(this.form.statusChanges, { initialValue: this.form.status });
  readonly isValid = computed(() => this.status() === 'VALID');

  readonly isSaving = signal(false);
  // Ошибка запроса — inline (role=alert), а не snackbar: пользователь остаётся в форме.
  readonly formError = signal('');

  // Триггер запроса: submit кладёт сюда пароли, дальше работает один конвейер из конструктора.
  private readonly submit$ = new Subject<{ currentPassword: string; password: string }>();

  constructor() {
    this.destroyRef.onDestroy(() => (this.destroyed = true));
    // takeUntilDestroyed стоит ДО exhaustMap: закрытый диалог больше не принимает новых
    // отправок, но пароль уже ушёл на сервер, и ответ должен дойти (токен кладёт в память
    // сам AuthService). Поэтому колбэк subscribe ниже показывает snackbar и после закрытия диалога, а
    // всё, что трогает вид (close, ошибки, фокус), — только пока диалог жив. exhaustMap гасит
    // повторный submit, пока запрос летит; catchError на внутреннем запросе освобождает
    // конвейер для повторной попытки.
    this.submit$
      .pipe(
        takeUntilDestroyed(),
        exhaustMap(({ currentPassword, password }) =>
          this.auth.changePassword(currentPassword, password).pipe(
            catchError((err) => {
              this.onChangeFailed(err);
              return EMPTY;
            }),
          ),
        ),
      )
      .subscribe(() => {
        this.notify.success(SUCCESS_MESSAGE);
        if (!this.destroyed) this.dialogRef.close(true);
      });
    // Устаревшая ошибка запроса не должна висеть после правки поля.
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.formError.set(''));
  }

  onSubmit(): void {
    if (this.isSaving()) return;
    if (this.form.invalid) {
      // Кнопка выглядит disabled, но Enter сюда попадает: показываем, что не так.
      this.form.markAllAsTouched();
      focusFirstInvalid(this.formEl()?.nativeElement);
      return;
    }
    const { currentPassword, password } = this.form.getRawValue();
    this.formError.set('');
    this.isSaving.set(true);
    // Esc и клик по фону не должны закрыть диалог, пока запрос летит.
    this.dialogRef.disableClose = true;
    this.submit$.next({ currentPassword, password });
  }

  private onChangeFailed(err: unknown): void {
    if (this.destroyed) return;
    this.isSaving.set(false);
    this.dialogRef.disableClose = false;
    this.showError(err);
  }

  private showError(err: unknown): void {
    // Сессия потеряна (refresh не удался): MainLayout уже уводит на логин и закроет диалог,
    // сообщение об этом покажет страница логина.
    if (!this.auth.isAuthenticated()) return;

    if (apiErrorCode(err) === 'CURRENT_PASSWORD_INVALID') {
      this.markFieldError(this.form.controls.currentPassword, 'currentPasswordInvalid', true);
      this.currentInput()?.nativeElement.focus();
      return;
    }
    const policy = passwordPolicyMessage(err);
    if (policy) {
      this.markFieldError(this.form.controls.password, 'passwordPolicy', policy);
      this.newInput()?.nativeElement.focus();
      return;
    }
    this.formError.set(authErrorMessage(err, FAILED_MESSAGE, ERROR_OVERRIDES));
  }

  // Ошибка сервера висит на контроле, пока поле не изменят: правка пересчитывает валидаторы.
  private markFieldError(control: FormControl<string>, key: string, value: unknown): void {
    control.setErrors({ [key]: value });
    control.markAsTouched();
  }
}
