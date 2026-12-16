import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  inject,
  signal,
  computed,
  ElementRef,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthCard } from '../../../components/auth-card/auth-card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  EMPTY,
  Subject,
  catchError,
  exhaustMap,
  finalize,
  map,
  of,
  startWith,
  switchMap,
  timer,
} from 'rxjs';
import { focusFirstInvalid } from '../../../services/form-focus';
import { AuthService } from '../../../services/auth';
import { AuthFlowService } from '../../../services/auth-flow';
import { authErrorMessage } from '../../../services/auth-errors';
import {
  DEMO_BUSY_TEXT,
  DEMO_ENDED_TEXT,
  DEMO_NOTE,
  DEMO_UNAVAILABLE_TEXT,
} from '../../../services/demo';
import { EMAIL_PATTERN } from '../../../services/auth-forms';
import { NotifyService } from '../../../services/notify';
import { PasswordToggle } from '../../../components/password-toggle/password-toggle';

const SPINNER_DELAY_MS = 200;

@Component({
  selector: 'app-login',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    AuthCard,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatProgressSpinnerModule,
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
  private readonly injector = inject(Injector);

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

  // «Try the demo» стоит вне формы и живёт своей цепочкой: ни isSubmitting, ни formError, ни поля
  // формы с ней не связаны, а блокируют друг друга только сами кнопки.
  protected readonly demoNote = DEMO_NOTE;
  readonly demoStarting = signal(false);
  // Спиннер в кнопке появляется, только если ответа нет уже SPINNER_DELAY_MS: быстрый ответ не мигает.
  readonly demoSpinner = signal(false);
  // Своя область под кнопкой, не formError: та относится ко входу и стоит над «Log in».
  readonly demoError = signal('');
  private readonly demoSlot = viewChild<ElementRef<HTMLElement>>('demoSlot');
  private readonly demo$ = new Subject<void>();
  // Вход и демо блокируют друг друга: пока идёт любое, обе кнопки aria-disabled.
  protected readonly busy = computed(() => this.isSubmitting() || this.demoStarting());

  constructor() {
    // Сессия оборвалась, пока пользователь работал: объясняем, почему он снова на логине.
    // Флаг ставит interceptor (при старте приложения без cookie его нет, кроме демо, у которого
    // вышел срок). Конец демо вместо обычного «сессия истекла»: показываем одно из двух.
    if (this.authService.sessionExpired()) {
      this.authService.sessionExpired.set(false);
      const demoEnded = this.authService.demoEnded();
      this.authService.demoEnded.set(false);
      this.notify.error(
        demoEnded ? DEMO_ENDED_TEXT : 'Your session has expired. Please sign in again.',
      );
    }
    // Устаревшая ошибка запроса не должна висеть после правки полей.
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.formError.set(''));

    // Создание демо — запись, как вход: exhaustMap не пускает второй запрос, пока первый в пути, а
    // takeUntilDestroyed последним: поздний ответ не должен открыть сессию на уже покинутой странице.
    this.demo$
      .pipe(
        exhaustMap(() => {
          this.demoStarting.set(true);
          return this.authService.startDemo().pipe(
            catchError((err) => {
              this.demoError.set(
                authErrorMessage(err, DEMO_UNAVAILABLE_TEXT, { DEMO_BUSY: DEMO_BUSY_TEXT }),
              );
              this.revealDemoError();
              return EMPTY;
            }),
            finalize(() => this.demoStarting.set(false)),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.router.navigate(['/category']));

    toObservable(this.demoStarting)
      .pipe(
        switchMap((starting) =>
          starting
            ? timer(SPINNER_DELAY_MS).pipe(
                map(() => true),
                startWith(false),
              )
            : of(false),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((show) => this.demoSpinner.set(show));
  }

  // На 320×568 и при зуме 200 % слот ошибки лежит за нижним краем, а фокус остаётся на кнопке:
  // без прокрутки человек не видит, что что-то произошло. `nearest` ничего не двигает, если слот виден.
  private revealDemoError(): void {
    afterNextRender(
      () =>
        this.demoSlot()?.nativeElement.scrollIntoView?.({ block: 'nearest', behavior: 'instant' }),
      { injector: this.injector },
    );
  }

  onDemo(): void {
    if (this.busy()) return;
    this.formError.set('');
    this.demoError.set('');
    this.demo$.next();
  }

  // Введённый адрес уходит на шаг email сброса через сервис, а не через URL.
  onForgotPassword(): void {
    this.flows.reset.draft.set(this.form.controls.email.value ?? '');
  }

  onLogin(): void {
    if (this.busy()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      focusFirstInvalid(this.formEl()?.nativeElement);
      return;
    }

    const { email, password } = this.form.getRawValue();

    this.formError.set('');
    this.demoError.set('');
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
