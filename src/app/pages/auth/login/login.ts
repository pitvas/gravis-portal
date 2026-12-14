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
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { focusFirstInvalid } from '../../../services/form-focus';
import { AuthService } from '../../../services/auth';

@Component({
  selector: 'app-login',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
  ],
  templateUrl: './login.html',
  styleUrl: './login.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Login {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  readonly form = new FormGroup({
    email: new FormControl('', [
      Validators.required,
      Validators.pattern(/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/),
    ]),
    password: new FormControl('', [Validators.required]),
  });

  readonly isSubmitting = signal(false);
  // Ошибка запроса показывается inline (role=alert), а не в snackbar: он исчезает
  // через пару секунд (WCAG 2.2.1) и не связан с формой (3.3.1).
  readonly formError = signal('');
  private readonly formEl = viewChild<ElementRef<HTMLFormElement>>('formEl');

  constructor() {
    // Устаревшая ошибка запроса не должна висеть после правки полей.
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.formError.set(''));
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
          this.formError.set(err?.error?.error ?? 'Invalid email or password');
        },
      });
  }
}
