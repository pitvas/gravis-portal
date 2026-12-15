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
import { ActivatedRoute, Router } from '@angular/router';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { finalize } from 'rxjs';
import { focusFirstInvalid } from '../../../services/form-focus';
import { authErrorMessage } from '../../../services/auth-errors';
import { AuthFlowService, FLOWS } from '../../../services/auth-flow';
import { EMAIL_PATTERN } from '../../../services/auth-forms';
import { FLOW_COPY, flowFromRoute } from '../flow-copy';

// Шаг email регистрации и сброса пароля: вариант задаёт data.flow маршрута.
@Component({
  selector: 'app-auth-email',
  imports: [
    ReactiveFormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
  ],
  templateUrl: './auth-email.html',
  styleUrl: './auth-email.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthEmail {
  private readonly router = inject(Router);
  private readonly flows = inject(AuthFlowService);
  private readonly destroyRef = inject(DestroyRef);

  readonly flow = flowFromRoute(inject(ActivatedRoute));
  readonly copy = FLOW_COPY[this.flow];

  // Подставлен адрес с логина, с шага verify («Back») или отправленный ранее.
  readonly emailControl = new FormControl(this.flows.state(this.flow).draft(), [
    Validators.required,
    Validators.pattern(EMAIL_PATTERN),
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
    this.flows
      .sendCode(this.flow, email)
      .pipe(
        finalize(() => this.isSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        // 'sent' и 'cooldown' (код уже ушёл) ведут в одно место: отсчёт идёт дальше.
        next: () => {
          this.router.navigate([FLOWS[this.flow].verify]);
        },
        error: (err) => {
          this.formError.set(authErrorMessage(err, this.copy.sendError));
        },
      });
  }

  // Явный маршрут, а не Location.back(): после прямого захода по ссылке история
  // увела бы за пределы приложения. Введённый адрес переносим в форму логина.
  onBack(): void {
    if (this.isSubmitting()) return;
    this.flows.setLoginEmail(this.emailControl.value ?? '');
    this.router.navigate(['/auth/login']);
  }
}
