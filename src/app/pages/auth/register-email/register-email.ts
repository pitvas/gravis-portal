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
import { finalize } from 'rxjs';
import { focusFirstInvalid } from '../../../services/form-focus';
import { AuthService } from '../../../services/auth';

@Component({
  selector: 'app-register-email',
  imports: [
    ReactiveFormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
  ],
  templateUrl: './register-email.html',
  styleUrl: './register-email.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterEmail {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  readonly emailControl = new FormControl('', [
    Validators.required,
    Validators.pattern(/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/),
  ]);

  // Группа нужна ради ngSubmit: без FormGroupDirective событие не стреляет и
  // браузер перезагрузил бы страницу нативным submit.
  readonly form = new FormGroup({ email: this.emailControl });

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

  onNext(): void {
    if (this.isSubmitting()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      focusFirstInvalid(this.formEl()?.nativeElement);
      return;
    }
    const email = this.emailControl.value ?? '';

    this.formError.set('');
    this.isSubmitting.set(true);
    this.authService
      .sendCode(email)
      .pipe(
        finalize(() => this.isSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.router.navigate(['/auth/register/verify']);
        },
        error: () => {
          this.formError.set('Failed to send verification code');
        },
      });
  }
}
