import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import {
  EMPTY,
  Observable,
  catchError,
  defer,
  finalize,
  // eslint-disable-next-line no-restricted-syntax -- Web Locks требуют Promise; отписка не должна обрывать запрос, который ротирует cookie
  firstValueFrom,
  from,
  map,
  tap,
  throwError,
  timeout,
} from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthFlowService } from './auth-flow';
import { UNDER_AUTH_LOCK, runUnderAuthLock } from './auth-lock';

const API_URL = `${environment.apiBaseUrl}/api/auth`;
// Смена пароля лежит вне /api/auth/: interceptor не ставит Bearer на /api/auth/*, а здесь он нужен.
const CHANGE_PASSWORD_URL = `${environment.apiBaseUrl}/api/account/password`;
const USER_KEY = 'gravis.user';
// Ключ старой версии портала, где access-токен лежал в localStorage. Сейчас токен
// только в памяти, а просроченный JWT остаётся в браузерах — убираем при старте.
const LEGACY_TOKEN_KEY = 'gravis.token';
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
  // Есть только у демо-аккаунта (ISO 8601): по нему портал и узнаёт демо.
  demoExpiresAt?: string;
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

  // Состояние шагов регистрации и сброса (email, токены, кулдаун) живёт в AuthFlowService.
  private flow = inject(AuthFlowService);

  // Сессия оборвалась на 401 от /refresh: страница логина покажет об этом сообщение один
  // раз (интерцептор грузится сразу, а snackbar лежит в ленивом чанке, поэтому он только
  // поднимает флаг). При старте приложения и при сетевом сбое флаг не ставится.
  sessionExpired = signal(false);
  // Оборванная сессия принадлежала демо: страница логина скажет, что демо закончилось
  // (вместо «сессия истекла»). Ставится вместе с sessionExpired.
  demoEnded = signal(false);

  // Access-токен хранится в памяти (не localStorage) — JS других вкладок
  // его не читает. При перезагрузке восстанавливается через /refresh (cookie).
  token = signal<string | null>(null);

  // Профиль пользователя — в localStorage только как кэш для UI, не для авторизации.
  currentUser = signal<AuthUser | null>(readUser());

  isAuthenticated = computed(() => this.token() !== null);

  isDemo = computed(() => !!this.currentUser()?.demoExpiresAt);

  // Тихий refresh при старте — восстанавливает access-токен из httpOnly-cookie.
  // Observable завершается при любом исходе (ошибка гасится): provideAppInitializer
  // ждёт именно complete, а упавший инициализатор уронил бы запуск приложения.
  // defer: ничего не происходит, пока на init() не подписались.
  init(): Observable<void> {
    return defer(() => {
      // Токен не должен жить в localStorage; удаляем безусловно и независимо от
      // результата refresh — ключ никем не читается, потерять нечего.
      localStorage.removeItem(LEGACY_TOKEN_KEY);
      return this.refresh().pipe(
        map(() => undefined),
        catchError((err) => {
          // Демо, у которого вышел срок, при старте выглядит так же, как отсутствие cookie, но
          // человеку нужно объяснение. Профиль (кэш или память) читаем до очистки; сетевой
          // сбой и таймаут — не конец демо.
          if (this.isDemo() && (err as { status?: number } | null)?.status === 401) {
            this.sessionExpired.set(true);
            this.demoEnded.set(true);
          }
          // Нет валидной cookie — пользователь не авторизован, это нормально.
          this.token.set(null);
          this.currentUser.set(null);
          localStorage.removeItem(USER_KEY);
          return EMPTY;
        }),
      );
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
      const run = runUnderAuthLock(post);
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

  register(details: RegisterDetails): Observable<AuthResponse> {
    const { email, token } = this.flow.register;
    // Шаг details закрыт guard-ом без токена; здесь — страховка от запроса, который API отклонит.
    if (!token()) return throwError(() => new Error('register: email is not verified'));
    return this.http
      .post<AuthResponse>(`${API_URL}/register`, {
        email: email(),
        ...details,
        verificationToken: token(),
      })
      .pipe(tap((res) => this.persistSession(res)));
  }

  login(email: string, password: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${API_URL}/login`, { email, password })
      .pipe(tap((res) => this.persistSession(res)));
  }

  // Демо без регистрации: сервер создаёт временный аккаунт, ответ как у входа (+ demoExpiresAt).
  startDemo(): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${API_URL}/demo`, {})
      .pipe(tap((res) => this.persistSession(res)));
  }

  // Сообщаем серверу — он удалит refresh-цепочку из БД и очистит cookie.
  // Возвращаем Observable, а не подписываемся здесь: вызывающий обязан дождаться
  // ответа перед уходом со страницы. Иначе навигация оборвёт запрос, cookie
  // останется валидной и тихий /refresh при следующем старте вернёт сессию.
  logout(): Observable<unknown> {
    return this.http.post(`${API_URL}/logout`, {}).pipe(finalize(() => this.clearSession()));
  }

  // Смена пароля из аккаунта. Ответ несёт новую пару токенов (все сессии пользователя на сервере
  // завершены, этому устройству открыта новая) и меняет refresh-cookie, поэтому запрос идёт под
  // тем же замком вкладок, что и /refresh: замок берёт authLockInterceptor по метке в контексте.
  // Токен и профиль кладутся в сервис при любом исходе подписки: если диалог успели закрыть
  // (уход со страницы), без этого в памяти остался бы уже отозванный access-токен.
  changePassword(currentPassword: string, newPassword: string): Observable<AuthResponse> {
    return defer(() =>
      from(
        firstValueFrom(
          this.http
            .post<AuthResponse>(
              CHANGE_PASSWORD_URL,
              { currentPassword, newPassword },
              { context: new HttpContext().set(UNDER_AUTH_LOCK, true) },
            )
            .pipe(tap((res) => this.setAccessToken(res.token, res.user))),
        ),
      ),
    );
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
    this.flow.clearAll();
    localStorage.removeItem(USER_KEY);
  }

  private persistSession(res: AuthResponse): void {
    this.token.set(res.token);
    this.currentUser.set(res.user);
    localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    this.flow.register.clear();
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
