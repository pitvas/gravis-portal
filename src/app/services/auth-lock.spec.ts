import { TestBed } from '@angular/core/testing';
import {
  HttpClient,
  HttpContext,
  provideHttpClient,
  withInterceptors,
  withXhr,
} from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { fakeLocks } from '../testing/fake-locks';
import { stubWebStorage } from '../testing/memory-storage';
import { AuthResponse, AuthService, AuthUser, REFRESH_TIMEOUT_MS } from './auth';
import { AUTH_INTERCEPTORS } from './auth-interceptors';
import {
  AUTH_LOCK_NAME,
  LOCKED_REQUEST_TIMEOUT_MS,
  UNDER_AUTH_LOCK,
  authLockInterceptor,
} from './auth-lock';

const REFRESH = '/api/auth/refresh';
const CHANGE = '/api/account/password';
const USER: AuthUser = { id: 'u1', email: 'a@b.co', firstName: 'Ann', lastName: 'Lee' };
const UNAUTH = { status: 401, statusText: 'Unauthorized' };
const tick = () => new Promise<void>((r) => setTimeout(r, 0));
// Ожидание с коротким потолком: взаимная блокировка должна дать быстрое падение теста,
// а не зависание до общего таймаута.
const eventually = <T>(fn: () => T) => vi.waitFor(fn, { timeout: 500, interval: 5 });

describe('замок вкладок: authLockInterceptor и порядок interceptor-ов', () => {
  let httpMock: HttpTestingController;
  let navigate: ReturnType<typeof vi.fn>;
  let locks: ReturnType<typeof fakeLocks>;

  function setup(interceptors = AUTH_INTERCEPTORS) {
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr(), withInterceptors(interceptors)),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    return { auth: TestBed.inject(AuthService), http: TestBed.inject(HttpClient) };
  }

  beforeEach(() => {
    stubWebStorage();
    locks = fakeLocks();
    vi.stubGlobal('navigator', { locks });
  });

  afterEach(() => {
    httpMock.verify();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const withLock = () => ({ context: new HttpContext().set(UNDER_AUTH_LOCK, true) });
  const session = (token: string): AuthResponse => ({ token, user: USER });
  const bearer = (url: string, token: string): TestRequest =>
    httpMock.expectOne(
      (r) => r.url === url && r.headers.get('Authorization') === `Bearer ${token}`,
    );

  describe('сам interceptor', () => {
    it('запрос без метки идёт без замка', () => {
      const { http } = setup();
      http.post('/api/other', {}).subscribe();
      httpMock.expectOne('/api/other').flush({});
      expect(locks.request).not.toHaveBeenCalled();
    });

    it('запрос с меткой уходит только под замком; замок отпускается после ответа', async () => {
      const { http } = setup();
      let result: unknown;
      http.post(CHANGE, {}, withLock()).subscribe((r) => (result = r));
      const req = await eventually(() => httpMock.expectOne(CHANGE));

      expect(locks.names).toEqual([AUTH_LOCK_NAME]);
      expect(locks.isHeld()).toBe(true);
      req.flush({ ok: 1 });
      await tick();

      expect(result).toEqual({ ok: 1 });
      expect(locks.isHeld()).toBe(false);
    });

    it('замок занят другой вкладкой: запрос уходит только после её освобождения', async () => {
      const { http } = setup();
      let freeOtherTab!: () => void;
      void locks.request(AUTH_LOCK_NAME, () => new Promise<void>((r) => (freeOtherTab = r)));
      await tick();

      http.post(CHANGE, {}, withLock()).subscribe();
      await tick();
      expect(httpMock.match(CHANGE)).toHaveLength(0);

      freeOtherTab();
      (await eventually(() => httpMock.expectOne(CHANGE))).flush({});
    });

    it('имя замка общее с refresh', async () => {
      const { auth, http } = setup();
      auth.refresh().subscribe();
      (await eventually(() => httpMock.expectOne(REFRESH))).flush(session('t'));
      await tick();
      http.post(CHANGE, {}, withLock()).subscribe();
      (await eventually(() => httpMock.expectOne(CHANGE))).flush({});
      await tick();
      expect(locks.names).toEqual([AUTH_LOCK_NAME, AUTH_LOCK_NAME]);
    });

    it('ошибка ответа освобождает замок и доходит вызывающему как есть', async () => {
      const { http } = setup();
      let status = 0;
      http.post(CHANGE, {}, withLock()).subscribe({ error: (e) => (status = e.status) });
      (await eventually(() => httpMock.expectOne(CHANGE))).flush(null, {
        status: 400,
        statusText: 'Bad',
      });
      await tick();

      expect(status).toBe(400);
      expect(locks.isHeld()).toBe(false);
    });

    it('отписка подписчика не отменяет отправленный запрос и не держит замок вечно', async () => {
      const { http } = setup();
      http.post(CHANGE, {}, withLock()).subscribe().unsubscribe();
      const req = await eventually(() => httpMock.expectOne(CHANGE));
      await tick();
      expect(req.cancelled).toBe(false);
      expect(locks.isHeld()).toBe(true);

      req.flush({});
      await tick();
      expect(locks.isHeld()).toBe(false);
    });

    it('таймаут 20 с: запрос отменяется, замок свободен, следующий refresh выполняется', async () => {
      vi.useFakeTimers();
      const { auth, http } = setup();
      let error: { name?: string } | undefined;
      http.post(CHANGE, {}, withLock()).subscribe({ error: (e) => (error = e) });
      await vi.advanceTimersByTimeAsync(0);
      const req = httpMock.expectOne(CHANGE);

      await vi.advanceTimersByTimeAsync(LOCKED_REQUEST_TIMEOUT_MS - 1);
      expect(error).toBeUndefined();
      expect(locks.isHeld()).toBe(true);
      await vi.advanceTimersByTimeAsync(1);

      expect(error?.name).toBe('TimeoutError');
      expect(req.cancelled).toBe(true);
      expect(locks.isHeld()).toBe(false);

      auth.refresh().subscribe();
      await vi.advanceTimersByTimeAsync(0);
      httpMock.expectOne(REFRESH).flush(session('after'));
      await vi.advanceTimersByTimeAsync(0);
      expect(auth.token()).toBe('after');
    });

    it('потолок не отсчитывается, пока замок ждёт другая вкладка', async () => {
      vi.useFakeTimers();
      const { http } = setup();
      let freeOtherTab!: () => void;
      void locks.request(AUTH_LOCK_NAME, () => new Promise<void>((r) => (freeOtherTab = r)));
      let error: unknown;
      http.post(CHANGE, {}, withLock()).subscribe({ error: (e) => (error = e) });

      await vi.advanceTimersByTimeAsync(LOCKED_REQUEST_TIMEOUT_MS * 2);
      expect(error).toBeUndefined();

      freeOtherTab();
      await vi.advanceTimersByTimeAsync(0);
      httpMock.expectOne(CHANGE).flush({});
      await vi.advanceTimersByTimeAsync(0);
      expect(error).toBeUndefined();
    });

    it('потолок смены пароля больше потолка refresh', () => {
      expect(LOCKED_REQUEST_TIMEOUT_MS).toBe(20_000);
      expect(LOCKED_REQUEST_TIMEOUT_MS).toBeGreaterThan(REFRESH_TIMEOUT_MS);
    });
  });

  describe('без Web Locks', () => {
    beforeEach(() => vi.stubGlobal('navigator', {}));

    it('запрос уходит сразу, без замка', () => {
      const { http } = setup();
      let result: unknown;
      http.post(CHANGE, {}, withLock()).subscribe((r) => (result = r));
      httpMock.expectOne(CHANGE).flush({ ok: 1 });
      return tick().then(() => expect(result).toEqual({ ok: 1 }));
    });

    it('отписка не отменяет запрос, таймаут отменяет', async () => {
      vi.useFakeTimers();
      const { http } = setup();
      http.post(CHANGE, {}, withLock()).subscribe().unsubscribe();
      await vi.advanceTimersByTimeAsync(0);
      const first = httpMock.expectOne(CHANGE);
      expect(first.cancelled).toBe(false);
      first.flush({});

      let error: { name?: string } | undefined;
      http.post(CHANGE, {}, withLock()).subscribe({ error: (e) => (error = e) });
      await vi.advanceTimersByTimeAsync(0);
      const second = httpMock.expectOne(CHANGE);
      await vi.advanceTimersByTimeAsync(LOCKED_REQUEST_TIMEOUT_MS);
      expect(error?.name).toBe('TimeoutError');
      expect(second.cancelled).toBe(true);
    });
  });

  describe('смена пароля через AuthService.changePassword', () => {
    it('Bearer ставится, тело и путь верны, успех обновляет токен и профиль', async () => {
      const { auth } = setup();
      auth.token.set('old');
      let result: AuthResponse | undefined;
      auth.changePassword('cur', 'new phrase').subscribe((r) => (result = r));

      const req = await eventually(() => bearer(CHANGE, 'old'));
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ currentPassword: 'cur', newPassword: 'new phrase' });
      expect(locks.isHeld()).toBe(true);
      req.flush(session('fresh'));
      await tick();

      expect(result).toEqual(session('fresh'));
      expect(auth.token()).toBe('fresh');
      expect(auth.currentUser()).toEqual(USER);
      expect(localStorage.getItem('gravis.user')).toBe(JSON.stringify(USER));
      expect(locks.isHeld()).toBe(false);
    });

    it('отписка не теряет ответ: новый токен всё равно кладётся в память', async () => {
      const { auth } = setup();
      auth.token.set('old');
      auth.changePassword('cur', 'new phrase').subscribe().unsubscribe();
      (await eventually(() => bearer(CHANGE, 'old'))).flush(session('fresh'));
      await tick();
      expect(auth.token()).toBe('fresh');
    });

    it('401 -> один /refresh -> повтор без взаимной блокировки на замке', async () => {
      const { auth } = setup();
      auth.token.set('expired');
      let result: AuthResponse | undefined;
      auth.changePassword('cur', 'new phrase').subscribe((r) => (result = r));

      // Первая попытка получила 401 под замком.
      (await eventually(() => bearer(CHANGE, 'expired'))).flush(null, UNAUTH);
      // Замок уже отпущен, refresh берёт его и уходит в сеть. Ждём с потолком: при замке
      // снаружи authInterceptor этот шаг не наступил бы никогда.
      const refresh = await eventually(() => httpMock.expectOne(REFRESH));
      expect(locks.isHeld()).toBe(true);
      refresh.flush(session('refreshed'));
      await tick();

      // Повтор через next снова берёт замок.
      (await eventually(() => bearer(CHANGE, 'refreshed'))).flush(session('changed'));
      await tick();

      expect(result).toEqual(session('changed'));
      expect(auth.token()).toBe('changed');
      expect(locks.names).toEqual([AUTH_LOCK_NAME, AUTH_LOCK_NAME, AUTH_LOCK_NAME]);
      expect(locks.isHeld()).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('401, затем refresh не удался: сессия очищена, переход на логин, замок свободен', async () => {
      const { auth } = setup();
      auth.token.set('expired');
      let status = 0;
      auth.changePassword('cur', 'new phrase').subscribe({ error: (e) => (status = e.status) });

      (await eventually(() => bearer(CHANGE, 'expired'))).flush(null, UNAUTH);
      (await eventually(() => httpMock.expectOne(REFRESH))).flush(null, UNAUTH);
      await tick();

      expect(status).toBe(401);
      expect(auth.token()).toBeNull();
      expect(navigate).toHaveBeenCalledWith(['/auth/login']);
      expect(auth.sessionExpired()).toBe(true);
      expect(locks.isHeld()).toBe(false);
    });

    it('параллельный refresh() ждёт окончания смены и уходит в сеть только после неё', async () => {
      const { auth } = setup();
      auth.token.set('old');
      auth.changePassword('cur', 'new phrase').subscribe();
      const change = await eventually(() => bearer(CHANGE, 'old'));

      auth.refresh().subscribe();
      await tick();
      expect(httpMock.match(REFRESH)).toHaveLength(0);

      change.flush(session('changed'));
      await tick();
      const refresh = await eventually(() => httpMock.expectOne(REFRESH));
      refresh.flush(session('rotated'));
      await tick();

      expect(auth.token()).toBe('rotated');
      expect(locks.isHeld()).toBe(false);
    });

    it('CURRENT_PASSWORD_INVALID (400): без /refresh, замок свободен, код доходит до вызывающего', async () => {
      const { auth } = setup();
      auth.token.set('old');
      let code: string | undefined;
      auth.changePassword('bad', 'new phrase').subscribe({ error: (e) => (code = e.error?.code) });

      (await eventually(() => bearer(CHANGE, 'old'))).flush(
        { error: 'x', code: 'CURRENT_PASSWORD_INVALID' },
        { status: 400, statusText: 'Bad Request' },
      );
      await tick();

      httpMock.expectNone(REFRESH);
      expect(code).toBe('CURRENT_PASSWORD_INVALID');
      expect(auth.token()).toBe('old');
      expect(locks.isHeld()).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('без Web Locks тот же сценарий 401 -> refresh -> повтор работает', async () => {
      vi.stubGlobal('navigator', {});
      const { auth } = setup();
      auth.token.set('expired');
      let result: AuthResponse | undefined;
      auth.changePassword('cur', 'new phrase').subscribe((r) => (result = r));

      (await eventually(() => bearer(CHANGE, 'expired'))).flush(null, UNAUTH);
      (await eventually(() => httpMock.expectOne(REFRESH))).flush(session('refreshed'));
      await tick();
      (await eventually(() => bearer(CHANGE, 'refreshed'))).flush(session('changed'));
      await tick();

      expect(result).toEqual(session('changed'));
    });
  });

  it('authLockInterceptor экспортируется и стоит в списке после authInterceptor', () => {
    expect(AUTH_INTERCEPTORS.indexOf(authLockInterceptor)).toBe(AUTH_INTERCEPTORS.length - 1);
    expect(AUTH_INTERCEPTORS).toHaveLength(2);
  });
});
