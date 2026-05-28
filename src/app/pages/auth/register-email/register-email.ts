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
})
export class RegisterEmail {
  private router = inject(Router);
  private authService = inject(AuthService);
  private snackBar = inject(MatSnackBar);

  emailControl = new FormControl('', [
    Validators.required,
    Validators.pattern(/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/),
  ]);

  isSubmitting = signal(false);

  onNext(): void {
    if (this.emailControl.invalid || !this.emailControl.value) return;

    this.isSubmitting.set(true);
    this.authService.sendCode(this.emailControl.value).subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.router.navigate(['/auth/register/verify']);
      },
      error: () => {
        this.isSubmitting.set(false);
        this.snackBar.open('Failed to send verification code', 'Close', { duration: 3000 });
      },
    });
  }
}