import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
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
})
export class RegisterVerify {
  private router = inject(Router);
  private snackBar = inject(MatSnackBar);
  authService = inject(AuthService);

  codeControl = new FormControl('', [
    Validators.required,
    Validators.pattern(/^\d{6}$/),
  ]);

  isSubmitting = signal(false);

  constructor() {
    if (!this.authService.pendingEmail()) {
      this.router.navigate(['/auth/register/email']);
    }
  }

  onNext(): void {
    if (this.codeControl.invalid || !this.codeControl.value) return;

    this.isSubmitting.set(true);
    this.authService.verifyCode(this.codeControl.value).subscribe({
      next: (res) => {
        this.isSubmitting.set(false);
        if (res.verified) {
          this.router.navigate(['/auth/register/details']);
        } else {
          this.snackBar.open('Invalid verification code', 'Close', { duration: 3000 });
        }
      },
      error: () => {
        this.isSubmitting.set(false);
        this.snackBar.open('Failed to verify code', 'Close', { duration: 3000 });
      },
    });
  }
}