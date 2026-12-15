import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { apiErrorCode, retryAfterSeconds } from './auth-errors';

const API_URL = `${environment.apiBaseUrl}/api/auth`;
// Совпадает с CODE_COOLDOWN на API (60 с на email).
export const CODE_COOLDOWN_MS = 60_000;

export type Flow = 'register' | 'reset';

// Маршруты и параметры двух флоу. Шаги email и verify общие, поэтому всё, что их различает,
// собрано здесь, а не размазано по компонентам и guard-ам.
export const FLOWS: Record<
  Flow,
  {
    email: string;
    verify: string;
    next: string; // шаг после verify: details / новый пароль
    codeLength: number;
    sendUrl: string;
    verifyUrl: string;
    // Куда guard шага «после verify» отправляет без токена.
    fallbackWithEmail: string;
  }
> = {
  register: {
    email: '/auth/register/email',
    verify: '/auth/register/verify',
    next: '/auth/register/details',
    codeLength: 6,
    sendUrl: `${API_URL}/send-code`,
    verifyUrl: `${API_URL}/verify-code`,
    fallbackWithEmail: '/auth/register/verify',
  },
  reset: {
    email: '/auth/reset/email',
    verify: '/auth/reset/verify',
    next: '/auth/reset/password',
    codeLength: 8,
    sendUrl: `${API_URL}/password-reset/send-code`,
    verifyUrl: `${API_URL}/password-reset/verify-code`,
    fallbackWithEmail: '/auth/reset/email',
  },
};

// Состояние одного флоу. Только в памяти: токен не должен жить в localStorage, а после
// перезагрузки флоу начинается заново.
export class FlowState {
  // Адрес, на который ушёл код; без него шаг verify недоступен.
  readonly email = signal('');
  // Одноразовый токен после verify-code (verificationToken / resetToken).
  readonly token = signal<string | null>(null);
  // Метка окончания кулдауна «Resend code» (мс с эпохи); 0 — кулдауна нет. Живёт здесь,
  // а не в компоненте: переживает уход на шаг email и возврат.
  readonly cooldownUntil = signal(0);
  // Что показывать в поле email: введённое на логине, возвращённое по «Back» или отправленное.
  readonly draft = signal('');

  clear(): void {
    this.email.set('');
    this.token.set(null);
    this.cooldownUntil.set(0);
    this.draft.set('');
  }
}

export type SendResult = 'sent' | 'cooldown';
export type VerifyResult =
  { verified: true } | { verified: false; reason: 'invalid' | 'attempts_exceeded' };

const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// Состояние и запросы кодов для регистрации и сброса пароля. Флоу разведены: подтверждённый
// email одного не открывает шаги другого (API это тоже проверяет — purpose у кода и токена).
@Injectable({ providedIn: 'root' })
export class AuthFlowService {
  private readonly http = inject(HttpClient);

  readonly register = new FlowState();
  readonly reset = new FlowState();
  // Email для формы логина: «Back» с шага email и успешный сброс пароля. Форма логина
  // забирает его один раз (takeLoginEmail).
  private readonly loginEmail = signal('');

  state(flow: Flow): FlowState {
    return flow === 'register' ? this.register : this.reset;
  }

  setLoginEmail(email: string): void {
    this.loginEmail.set(email);
  }

  takeLoginEmail(): string {
    const email = this.loginEmail();
    this.loginEmail.set('');
    return email;
  }

  clearAll(): void {
    this.register.clear();
    this.reset.clear();
    this.loginEmail.set('');
  }

  // 'sent' — письмо запрошено; 'cooldown' — код уже отправлен (тот же адрес в кулдауне или
  // 429 CODE_COOLDOWN): пользователю туда же, на verify, отсчёт продолжается.
  sendCode(flow: Flow, email: string): Observable<SendResult> {
    const state = this.state(flow);
    if (sameEmail(state.email(), email) && state.cooldownUntil() > Date.now()) {
      state.draft.set(email);
      return of('cooldown');
    }
    // Новый код аннулирует старый, а с ним и подтверждение: токен прежнего кода не нужен.
    state.token.set(null);
    return this.http.post(FLOWS[flow].sendUrl, { email }).pipe(
      map((): SendResult => {
        this.accept(state, email, CODE_COOLDOWN_MS);
        return 'sent';
      }),
      catchError((err) => {
        if (apiErrorCode(err) !== 'CODE_COOLDOWN') return throwError(() => err);
        const seconds = retryAfterSeconds(err);
        this.accept(state, email, seconds === null ? CODE_COOLDOWN_MS : seconds * 1000);
        return of<SendResult>('cooldown');
      }),
    );
  }

  verifyCode(flow: Flow, code: string): Observable<VerifyResult> {
    const state = this.state(flow);
    return this.http
      .post<{
        verified: boolean;
        verificationToken?: string;
        resetToken?: string;
        reason?: string;
      }>(FLOWS[flow].verifyUrl, { email: state.email(), code })
      .pipe(
        map((res): VerifyResult => {
          if (!res.verified) {
            state.token.set(null);
            return {
              verified: false,
              reason: res.reason === 'attempts_exceeded' ? 'attempts_exceeded' : 'invalid',
            };
          }
          const token = flow === 'register' ? res.verificationToken : res.resetToken;
          // Подтверждение без токена продолжить нельзя (API его всегда выдаёт): это сбой.
          if (!token) throw new Error('verify-code: token is missing');
          state.token.set(token);
          return { verified: true };
        }),
      );
  }

  // POST /password-reset. Успех очищает флоу и оставляет email для формы логина.
  resetPassword(password: string): Observable<void> {
    const email = this.reset.email();
    return this.http
      .post(`${API_URL}/password-reset`, {
        email,
        resetToken: this.reset.token(),
        password,
      })
      .pipe(
        map(() => {
          this.reset.clear();
          this.loginEmail.set(email);
        }),
      );
  }

  private accept(state: FlowState, email: string, cooldownMs: number): void {
    state.email.set(email);
    state.draft.set(email);
    state.cooldownUntil.set(Date.now() + cooldownMs);
  }
}
