import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { finalize } from 'rxjs';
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
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  // Публичный: шаблон показывает адрес, на который ушёл код.
  readonly authService = inject(AuthService);

  readonly codeControl = new FormControl('', [Validators.required, Validators.pattern(/^\d{6}$/)]);

  readonly isSubmitting = signal(false);

  onNext(): void {
    if (this.codeControl.invalid || !this.codeControl.value) return;

    this.isSubmitting.set(true);
    this.authService
      .verifyCode(this.codeControl.value)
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
            this.snackBar.open('Invalid verification code', 'Close', { duration: 3000 });
          }
        },
        error: () => {
          this.snackBar.open('Failed to verify code', 'Close', { duration: 3000 });
        },
      });
  }
}
