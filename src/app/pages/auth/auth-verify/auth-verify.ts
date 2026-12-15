import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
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
import { createCountdown, formatCountdown } from '../../../services/countdown';
import { FLOW_COPY, flowFromRoute } from '../flow-copy';

const STATUS_CODE_SENT = 'Code sent';
const STATUS_COOLDOWN = 'A code was sent a moment ago. Check your email.';
const STATUS_READY = 'You can request a new code now';
// Регион очищается и заполняется заново с паузой: одинаковый текст, записанный подряд,
// скринридер второй раз не прочитает.
const ANNOUNCE_DELAY_MS = 100;

// Шаг verify регистрации и сброса пароля: вариант задаёт data.flow маршрута.
@Component({
  selector: 'app-auth-verify',
  imports: [
    ReactiveFormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
  ],
  templateUrl: './auth-verify.html',
  styleUrl: './auth-verify.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthVerify {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly flows = inject(AuthFlowService);

  readonly flow = flowFromRoute(inject(ActivatedRoute));
  readonly copy = FLOW_COPY[this.flow];
  readonly codeLength = FLOWS[this.flow].codeLength;
  readonly placeholder = '12345678'.slice(0, this.codeLength);
  // Публичный: шаблон показывает адрес, на который ушёл код.
  readonly email = this.flows.state(this.flow).email;

  readonly codeControl = new FormControl('', [
    Validators.required,
    Validators.pattern(new RegExp(`^\\d{${this.codeLength}}$`)),
  ]);

  // Группа нужна ради ngSubmit: без FormGroupDirective событие не стреляет и
  // браузер перезагрузил бы страницу нативным submit.
  readonly form = new FormGroup({ code: this.codeControl });

  readonly isSubmitting = signal(false);
  readonly isResending = signal(false);
  // Проверка кода и повторная отправка не идут одновременно: ответ на старый код после
  // выдачи нового только запутал бы.
  readonly isBusy = computed(() => this.isSubmitting() || this.isResending());
  // Inline-ошибка (role=alert): snackbar на 3 с не соответствует WCAG 2.2.1/3.3.1.
  readonly formError = signal('');
  // Объявления для скринридера (постоянный role="status").
  readonly status = signal('');

  // Секунды до конца кулдауна, считаются от метки в сервисе.
  readonly remaining = createCountdown(this.flows.state(this.flow).cooldownUntil);
  readonly remainingLabel = computed(() => formatCountdown(this.remaining()));

  private readonly formEl = viewChild<ElementRef<HTMLFormElement>>('formEl');
  private readonly codeInput = viewChild<ElementRef<HTMLInputElement>>('codeInput');

  private cooldownWasRunning = false;
  private announceTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // Устаревшая ошибка запроса не должна висеть после правки полей.
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.formError.set(''));

    // Кулдаун закончился, пока пользователь на странице: говорим об этом один раз.
    // Если страницу открыли уже после конца отсчёта, сообщать не о чем.
    effect(() => {
      const left = this.remaining();
      if (left > 0) {
        this.cooldownWasRunning = true;
      } else if (this.cooldownWasRunning) {
        this.cooldownWasRunning = false;
        untracked(() => this.announce(STATUS_READY));
      }
    });

    this.destroyRef.onDestroy(() => clearTimeout(this.announceTimer));
  }

  onNext(): void {
    if (this.isBusy()) return;
    if (this.formatInvalid()) {
      this.form.markAllAsTouched();
      focusFirstInvalid(this.formEl()?.nativeElement);
      return;
    }
    const code = this.codeControl.value ?? '';

    this.formError.set('');
    // Ответ сервера о прошлом вводе (invalidCode, attemptsExceeded) к новой проверке не относится.
    this.codeControl.updateValueAndValidity({ emitEvent: false });
    this.isSubmitting.set(true);
    this.flows
      .verifyCode(this.flow, code)
      .pipe(
        finalize(() => this.isSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (res) => {
          if (res.verified) {
            this.router.navigate([FLOWS[this.flow].next]);
          } else {
            // Ошибка на самом поле (aria-invalid + mat-error) и фокус в него: пользователь
            // сразу правит код. Сброс произойдёт при следующем изменении значения.
            this.codeControl.setErrors(
              res.reason === 'attempts_exceeded'
                ? { attemptsExceeded: true }
                : { invalidCode: true },
            );
            this.codeControl.markAsTouched();
            this.codeInput()?.nativeElement.focus();
          }
        },
        error: (err) => {
          this.formError.set(authErrorMessage(err, 'Failed to verify code'));
        },
      });
  }

  // Неполный код (формат) блокирует Next. Ответ сервера («неверный», «слишком много попыток»)
  // — нет: код вводить дальше бессмысленно, но повтор безвреден, ответ будет тем же.
  formatInvalid(): boolean {
    return this.codeControl.hasError('required') || this.codeControl.hasError('pattern');
  }

  onResend(): void {
    // aria-disabled не останавливает клик: в кулдауне и во время запроса он ничего не делает.
    if (this.isBusy() || this.remaining() > 0) return;

    this.formError.set('');
    this.isResending.set(true);
    this.flows
      .sendCode(this.flow, this.email())
      .pipe(
        finalize(() => this.isResending.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (result) => {
          if (result === 'sent') {
            // Старый код аннулирован: введённое значение и его ошибка больше не нужны.
            this.codeControl.reset('');
            this.announce(STATUS_CODE_SENT);
          } else {
            this.announce(STATUS_COOLDOWN);
          }
        },
        error: (err) => {
          this.formError.set(authErrorMessage(err, this.copy.sendError));
        },
      });
  }

  // Явный маршрут, а не Location.back(). Адрес остаётся в поле email, чтобы поправить опечатку.
  onBack(): void {
    if (this.isBusy()) return;
    this.flows.state(this.flow).draft.set(this.email());
    this.router.navigate([FLOWS[this.flow].email]);
  }

  private announce(message: string): void {
    clearTimeout(this.announceTimer);
    this.status.set('');
    this.announceTimer = setTimeout(() => this.status.set(message), ANNOUNCE_DELAY_MS);
  }
}
