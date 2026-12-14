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
import { finalize } from 'rxjs';
import { focusFirstInvalid } from '../../../services/form-focus';
import { AuthService } from '../../../services/auth';

@Component({
  selector: 'app-register-verify',
  imports: [
    ReactiveFormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
  ],
  templateUrl: './register-verify.html',
  styleUrl: './register-verify.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterVerify {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  // Публичный: шаблон показывает адрес, на который ушёл код.
  readonly authService = inject(AuthService);

  readonly codeControl = new FormControl('', [Validators.required, Validators.pattern(/^\d{6}$/)]);

  // Группа нужна ради ngSubmit: без FormGroupDirective событие не стреляет и
  // браузер перезагрузил бы страницу нативным submit.
  readonly form = new FormGroup({ code: this.codeControl });

  readonly isSubmitting = signal(false);
  // Inline-ошибка (role=alert): snackbar на 3 с не соответствует WCAG 2.2.1/3.3.1.
  readonly formError = signal('');
  private readonly formEl = viewChild<ElementRef<HTMLFormElement>>('formEl');

  private readonly codeInput = viewChild<ElementRef<HTMLInputElement>>('codeInput');

  constructor() {
    // Устаревшая ошибка запроса не должна висеть после правки полей.
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.formError.set(''));
  }

  onNext(): void {
    if (this.isSubmitting()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      focusFirstInvalid(this.formEl()?.nativeElement);
      return;
    }
    const code = this.codeControl.value ?? '';

    this.formError.set('');
    this.isSubmitting.set(true);
    this.authService
      .verifyCode(code)
      .pipe(
        finalize(() => this.isSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (res) => {
          // Состояние (emailVerified, токен если пришёл) уже сохранено в AuthService
          // (tap в verifyCode). verified без токена — старый API на время выкладки.
          if (res.verified) {
            this.router.navigate(['/auth/register/details']);
          } else {
            // Ошибка на самом поле (aria-invalid + mat-error) и фокус в него: пользователь
            // сразу правит код. Сброс произойдёт при следующем изменении значения.
            this.codeControl.setErrors({ invalidCode: true });
            this.codeControl.markAsTouched();
            this.codeInput()?.nativeElement.focus();
          }
        },
        error: () => {
          this.formError.set('Failed to verify code');
        },
      });
  }
}
