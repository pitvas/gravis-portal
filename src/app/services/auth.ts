import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, finalize, firstValueFrom, from, tap, timeout } from 'rxjs';
import { environment } from '../../environments/environment';

const API_URL = `${environment.apiBaseUrl}/api/auth`;
const USER_KEY = 'gravis.user';
// Ключ старой версии портала, где access-токен лежал в localStorage. Сейчас токен
// только в памяти, а просроченный JWT остаётся в браузерах — убираем при старте.
const LEGACY_TOKEN_KEY = 'gravis.token';
// Имя общего для вкладок замка (Web Locks) на refresh.
const REFRESH_LOCK = 'gravis.auth.refresh';
// Потолок на один /refresh. Запрос держит замок, а за ним могут стоять другие вкладки,
// поэтому зависший ответ не должен блокировать их: по таймауту запрос отменяется,
// замок освобождается. Для маленького JSON-запроса 10 с — с большим запасом.
export const REFRESH_TIMEOUT_MS = 10_000;

export interface RegisterDetails {
  firstName: string;
  lastName: string;
  password: string;
}

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private http = inject(HttpClient);
  // Текущий общий /refresh этой вкладки; null, когда запроса нет.
  private inflight: Promise<AuthResponse> | null = null;

  // Промежуточное состояние двухшагового регистра.
  pendingEmail = signal('');

  // Одноразовый токен подтверждения e-mail из verify-code. Нужен register, чтобы
  // API убедился: регистрируется тот же клиент, что ввёл код (иначе знающий чужой
  // e-mail мог бы занять его, пока владелец на шаге details). Только в памяти —
  // как и access-токен, не в localStorage/sessionStorage.
  verificationToken = signal<string | null>(null);

  // Факт «email подтверждён» отдельно от токена: на время выкладки старый API токен
  // не возвращает (verified: true без verificationToken), а флоу должен работать
  // с обеими версиями API. Проверку токена делает API, поэтому портал от этого
  // не менее безопасен. После выкладки нового API ветка «verified без токена» не срабатывает.
  emailVerified = signal(false);

  // Access-токен хранится в памяти (не localStorage) — JS других вкладок
  // его не читает. При перезагрузке восстанавливается через /refresh (cookie).
  token = signal<string | null>(null);

  // Профиль пользователя — в localStorage только как кэш для UI, не для авторизации.
  currentUser = signal<AuthUser | null>(readUser());

  isAuthenticated = computed(() => this.token() !== null);

  // Тихий refresh при старте — восстанавливает access-токен из httpOnly-cookie.
  // Возвращает Promise, чтобы provideAppInitializer мог дождаться.
  init(): Promise<void> {
    // Токен не должен жить в localStorage; удаляем безусловно и независимо от
    // результата refresh — ключ никем не читается, потерять нечего.
    localStorage.removeItem(LEGACY_TOKEN_KEY);
    return new Promise((resolve) => {
      this.refresh().subscribe({
        next: () => resolve(),
        error: () => {
          // Нет валидной cookie — пользователь не авторизован, это нормально.
          this.token.set(null);
          this.currentUser.set(null);
          localStorage.removeItem(USER_KEY);
          resolve();
        },
      });
    });
  }

  // Единственное место, где вызывается /refresh (init и interceptor). Ротация делает
  // refresh-токен одноразовым: два запроса с одним токеном выглядят для API как кража
  // и завершают сессию. Поэтому: (1) в одной вкладке параллельные вызовы делят один
  // запрос; (2) между вкладками он идёт под замком Web Locks — вторая вкладка стартует,
  // когда первая уже получила новую cookie (без Web Locks замка нет); (3) запрос живёт
  // сам по себе: отписка подписчика (уход со страницы) его не отменяет — сервер мог уже
  // сделать ротацию, и потерянный ответ оставил бы вкладку со старой cookie.
  // Успех сразу кладёт токен и профиль в сервис.
  refresh(): Observable<AuthResponse> {
    if (!this.inflight) {
      const post = () =>
        firstValueFrom(
          this.http.post<AuthResponse>(`${API_URL}/refresh`, {}).pipe(
            timeout(REFRESH_TIMEOUT_MS),
            tap((res) => this.setAccessToken(res.token, res.user)),
          ),
        );
      const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
      const run: Promise<AuthResponse> = locks ? locks.request(REFRESH_LOCK, post) : post();
      // Поле очищается до того, как подписчики увидят результат (finally раньше их then).
      const tracked: Promise<AuthResponse> = run.finally(() => {
        if (this.inflight === tracked) this.inflight = null;
      });
      // Ошибку получают подписчики; без них промис не должен давать unhandled rejection.
      tracked.catch(() => undefined);
      this.inflight = tracked;
    }
    return from(this.inflight);
  }

  sendCode(email: string): Observable<{ success: boolean }> {
    this.pendingEmail.set(email);
    // Новая регистрация с шага email: старое подтверждение к новому адресу не относится.
    this.verificationToken.set(null);
    this.emailVerified.set(false);
    return this.http.post<{ success: boolean }>(`${API_URL}/send-code`, { email });
  }

  verifyCode(code: string): Observable<{ verified: boolean; verificationToken?: string }> {
    return this.http
      .post<{ verified: boolean; verificationToken?: string }>(`${API_URL}/verify-code`, {
        email: this.pendingEmail(),
        code,
      })
      .pipe(
        tap((res) => {
          this.emailVerified.set(res.verified);
          this.verificationToken.set(res.verified ? (res.verificationToken ?? null) : null);
        }),
      );
  }

  register(details: RegisterDetails): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${API_URL}/register`, {
        email: this.pendingEmail(),
        ...details,
        // Без токена (старый API) поле не отправляем вовсе.
        ...(this.verificationToken() ? { verificationToken: this.verificationToken() } : {}),
      })
      .pipe(tap((res) => this.persistSession(res)));
  }

  login(email: string, password: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${API_URL}/login`, { email, password })
      .pipe(tap((res) => this.persistSession(res)));
  }

  // Сообщаем серверу — он удалит refresh-цепочку из БД и очистит cookie.
  // Возвращаем Observable, а не подписываемся здесь: вызывающий обязан дождаться
  // ответа перед уходом со страницы. Иначе навигация оборвёт запрос, cookie
  // останется валидной и тихий /refresh при следующем старте вернёт сессию.
  logout(): Observable<unknown> {
    return this.http.post(`${API_URL}/logout`, {}).pipe(finalize(() => this.clearSession()));
  }

  // Обновляем access-токен из нового ответа /refresh (вызывается из interceptor).
  setAccessToken(token: string, user: AuthUser): void {
    this.token.set(token);
    this.currentUser.set(user);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  clearSession(): void {
    this.token.set(null);
    this.currentUser.set(null);
    this.pendingEmail.set('');
    this.verificationToken.set(null);
    this.emailVerified.set(false);
    localStorage.removeItem(USER_KEY);
  }

  private persistSession(res: AuthResponse): void {
    this.token.set(res.token);
    this.currentUser.set(res.user);
    localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    this.pendingEmail.set('');
    this.verificationToken.set(null);
    this.emailVerified.set(false);
  }
}

function readUser(): AuthUser | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}
