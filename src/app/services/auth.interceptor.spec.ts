import { TestBed } from '@angular/core/testing';
import { lastValueFrom } from 'rxjs';
import { HttpClient, provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { stubWebStorage } from '../testing/memory-storage';
import { AuthService, AuthUser } from './auth';
import { authInterceptor } from './auth.interceptor';

const BASE = '';
const REFRESH = `${BASE}/api/auth/refresh`;
const USER: AuthUser = { id: 'u1', email: 'a@b.co', firstName: 'Ann', lastName: 'Lee' };
// Результат общего refresh приходит через промис: даём микрозадачам отработать.
const tick = () => new Promise<void>((r) => setTimeout(r, 0));
const UNAUTH = { status: 401, statusText: 'Unauthorized' };

// init() возвращает холодный Observable: подписываемся сразу и ждём complete, как provideAppInitializer.
const initDone = (auth: AuthService): Promise<void> =>
  lastValueFrom(auth.init(), { defaultValue: undefined });

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let auth: AuthService;
  let navigate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    stubWebStorage();
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr(), withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate } },
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });

  // verify() ловит и зависшие запросы: тест обязан довести refresh-цикл до конца,
  // иначе module-level isRefreshing протечёт в следующие тесты.
  afterEach(() => {
    httpMock.verify();
    vi.unstubAllGlobals();
  });

  // Собирает исход запроса, не бросая при ошибке.
  function call(url: string) {
    const out: { value?: unknown; error?: { status: number }; done: boolean } = { done: false };
    http.get(url).subscribe({
      next: (v) => (out.value = v),
      error: (e) => ((out.error = e), (out.done = true)),
      complete: () => (out.done = true),
    });
    return out;
  }

  // Запрос с Authorization-заголовком нужного токена (после retry URL тот же).
  function expectWithToken(url: string, token: string): TestRequest {
    return httpMock.expectOne(
      (r) => r.url === url && r.headers.get('Authorization') === `Bearer ${token}`,
    );
  }

  describe('Bearer-заголовок (кроме /api/auth/)', () => {
    it('добавляется к защищённому запросу при наличии токена', async () => {
      auth.token.set('tok');
      call(`${BASE}/api/categories`);
      const req = httpMock.expectOne(`${BASE}/api/categories`);
      expect(req.request.headers.get('Authorization')).toBe('Bearer tok');
      req.flush({});
    });

    it('не добавляется без токена', async () => {
      call(`${BASE}/api/categories`);
      const req = httpMock.expectOne(`${BASE}/api/categories`);
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush({});
    });

    it('не добавляется к /api/auth/* даже с токеном', async () => {
      auth.token.set('tok');
      http.post(`${BASE}/api/auth/login`, {}).subscribe();
      const req = httpMock.expectOne(`${BASE}/api/auth/login`);
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush({});
    });
  });

  describe('401 на защищённом запросе', () => {
    it('один /refresh, повтор с новым токеном, вызывающий получает повторный ответ', async () => {
      auth.token.set('old');
      const out = call(`${BASE}/api/cards/1`);

      httpMock.expectOne(`${BASE}/api/cards/1`).flush(null, UNAUTH);

      const refresh = httpMock.expectOne(REFRESH);
      expect(refresh.request.method).toBe('POST');
      expect(refresh.request.withCredentials).toBe(false);
      expect(refresh.request.headers.has('Authorization')).toBe(false);
      refresh.flush({ token: 'new', user: USER });
      await tick();

      expect(auth.token()).toBe('new');
      expect(auth.currentUser()).toEqual(USER);
      expectWithToken(`${BASE}/api/cards/1`, 'new').flush({ ok: 1 });

      expect(out.value).toEqual({ ok: 1 });
      expect(out.error).toBeUndefined();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('гонка: 3 параллельных 401 дают ровно ОДИН /refresh, все три повторены и успешны', async () => {
      auth.token.set('old');
      const urls = ['a', 'b', 'c'].map((p) => `${BASE}/api/${p}`);
      const outs = urls.map(call);

      for (const url of urls) {
        expectWithToken(url, 'old').flush(null, UNAUTH);
      }

      // Ровно один refresh (expectOne упадёт, если их два).
      httpMock.expectOne(REFRESH).flush({ token: 'new', user: USER });
      await tick();

      urls.forEach((url, i) => expectWithToken(url, 'new').flush({ i }));

      outs.forEach((out, i) => {
        expect(out.value).toEqual({ i });
        expect(out.error).toBeUndefined();
      });
      expect(navigate).not.toHaveBeenCalled();
    });

    it('после завершённого refresh следующий 401 запускает новый refresh (лок снят)', async () => {
      auth.token.set('t0');
      const first = call(`${BASE}/api/x`);
      httpMock.expectOne(`${BASE}/api/x`).flush(null, UNAUTH);
      httpMock.expectOne(REFRESH).flush({ token: 't1', user: USER });
      await tick();
      expectWithToken(`${BASE}/api/x`, 't1').flush('ok1');
      expect(first.value).toBe('ok1');

      const second = call(`${BASE}/api/y`);
      expectWithToken(`${BASE}/api/y`, 't1').flush(null, UNAUTH);
      httpMock.expectOne(REFRESH).flush({ token: 't2', user: USER });
      await tick();
      expectWithToken(`${BASE}/api/y`, 't2').flush('ok2');
      expect(second.value).toBe('ok2');
    });
  });

  describe('refresh не удался', () => {
    it('clearSession, редирект на /auth/login, исходный запрос завершается ошибкой', async () => {
      auth.setAccessToken('old', USER);
      const out = call(`${BASE}/api/cards/1`);

      httpMock.expectOne(`${BASE}/api/cards/1`).flush(null, UNAUTH);
      httpMock.expectOne(REFRESH).flush(null, UNAUTH);
      await tick();

      expect(out.done).toBe(true);
      expect(out.error?.status).toBe(401);
      expect(auth.token()).toBeNull();
      expect(auth.currentUser()).toBeNull();
      expect(localStorage.getItem('gravis.user')).toBeNull();
      expect(navigate).toHaveBeenCalledWith(['/auth/login']);
    });

    it('3 параллельных запроса: один refresh, все три завершаются ошибкой (никто не виснет)', async () => {
      auth.token.set('old');
      const urls = ['a', 'b', 'c'].map((p) => `${BASE}/api/${p}`);
      const outs = urls.map(call);

      for (const url of urls) {
        expectWithToken(url, 'old').flush(null, UNAUTH);
      }
      httpMock.expectOne(REFRESH).flush(null, { status: 401, statusText: 'Unauthorized' });
      await tick();

      outs.forEach((out) => {
        expect(out.done).toBe(true);
        expect(out.error?.status).toBe(401);
      });
      expect(auth.token()).toBeNull();
      expect(navigate).toHaveBeenCalledTimes(1);
    });

    it('сетевая ошибка refresh тоже разлогинивает', async () => {
      auth.token.set('old');
      const out = call(`${BASE}/api/a`);
      httpMock.expectOne(`${BASE}/api/a`).flush(null, UNAUTH);
      httpMock.expectOne(REFRESH).error(new ProgressEvent('error'));
      await tick();

      expect(out.done).toBe(true);
      expect(auth.token()).toBeNull();
      expect(navigate).toHaveBeenCalledWith(['/auth/login']);
    });
  });

  describe('сообщение «сессия истекла»', () => {
    it('refresh вернул 401: поднят флаг для страницы логина', async () => {
      auth.setAccessToken('old', USER);
      call(`${BASE}/api/cards/1`);
      httpMock.expectOne(`${BASE}/api/cards/1`).flush(null, UNAUTH);
      httpMock.expectOne(REFRESH).flush(null, UNAUTH);
      await tick();

      expect(auth.sessionExpired()).toBe(true);
      expect(navigate).toHaveBeenCalledWith(['/auth/login']);
    });

    it('3 параллельных 401: один переход и флаг поднят', async () => {
      auth.token.set('old');
      ['a', 'b', 'c'].forEach((u) => call(`${BASE}/api/${u}`));
      for (const u of ['a', 'b', 'c'])
        expectWithToken(`${BASE}/api/${u}`, 'old').flush(null, UNAUTH);
      httpMock.expectOne(REFRESH).flush(null, UNAUTH);
      await tick();

      expect(navigate).toHaveBeenCalledTimes(1);
      expect(auth.sessionExpired()).toBe(true);
    });

    it.each([
      ['сетевая ошибка', () => httpMock.expectOne(REFRESH).error(new ProgressEvent('error'))],
      [
        '500',
        () => httpMock.expectOne(REFRESH).flush(null, { status: 500, statusText: 'Server Error' }),
      ],
    ])('refresh: %s — выход на логин без сообщения', async (_name, fail) => {
      auth.token.set('old');
      call(`${BASE}/api/a`);
      httpMock.expectOne(`${BASE}/api/a`).flush(null, UNAUTH);
      fail();
      await tick();

      expect(auth.sessionExpired()).toBe(false);
      expect(navigate).toHaveBeenCalledWith(['/auth/login']);
    });

    it('старт приложения без cookie (init, 401): сообщения нет', async () => {
      const done = initDone(auth);
      httpMock.expectOne(REFRESH).flush(null, UNAUTH);
      await done;

      expect(auth.sessionExpired()).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('успешный refresh флаг не трогает', async () => {
      auth.token.set('old');
      call(`${BASE}/api/a`);
      httpMock.expectOne(`${BASE}/api/a`).flush(null, UNAUTH);
      httpMock.expectOne(REFRESH).flush({ token: 'new', user: USER });
      await tick();
      expectWithToken(`${BASE}/api/a`, 'new').flush({});

      expect(auth.sessionExpired()).toBe(false);
    });
  });

  describe('ошибки, которые не трогаем', () => {
    it('401 на самом /api/auth/* пробрасывается без refresh', async () => {
      auth.token.set('tok');
      let status = 0;
      http.post(`${BASE}/api/auth/login`, {}).subscribe({ error: (e) => (status = e.status) });
      httpMock.expectOne(`${BASE}/api/auth/login`).flush(null, UNAUTH);

      httpMock.expectNone(REFRESH);
      expect(status).toBe(401);
      expect(auth.token()).toBe('tok');
      expect(navigate).not.toHaveBeenCalled();
    });

    it.each([400, 403, 404, 500])('%i пробрасывается без refresh и без logout', async (code) => {
      auth.token.set('tok');
      const out = call(`${BASE}/api/a`);
      httpMock.expectOne(`${BASE}/api/a`).flush(null, { status: code, statusText: 'Err' });

      httpMock.expectNone(REFRESH);
      expect(out.error?.status).toBe(code);
      expect(auth.token()).toBe('tok');
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('refresh успешен, но повтор исходного запроса упал не по 401', () => {
    // Гарантия: ошибка повтора доходит до вызывающего как есть; сессия и новый
    // токен остаются, редиректа на логин нет.
    it.each([500, 404])(
      'ошибка %i повтора пробрасывается вызывающему, сессия остаётся',
      async (code) => {
        auth.token.set('old');
        const out = call(`${BASE}/api/a`);
        httpMock.expectOne(`${BASE}/api/a`).flush(null, UNAUTH);
        httpMock.expectOne(REFRESH).flush({ token: 'new', user: USER });
        await tick();
        expectWithToken(`${BASE}/api/a`, 'new').flush(null, { status: code, statusText: 'Err' });

        expect(out.error?.status).toBe(code);
        expect(auth.token()).toBe('new');
        expect(navigate).not.toHaveBeenCalled();
      },
    );

    it('повтор снова вернул 401: ровно один /refresh, без цикла, ошибка уходит вызывающему', async () => {
      auth.token.set('old');
      const out = call(`${BASE}/api/a`);
      httpMock.expectOne(`${BASE}/api/a`).flush(null, UNAUTH);
      httpMock.expectOne(REFRESH).flush({ token: 'new', user: USER });
      await tick();
      expectWithToken(`${BASE}/api/a`, 'new').flush(null, UNAUTH);

      httpMock.expectNone(REFRESH);
      expect(out.done).toBe(true);
      expect(out.error?.status).toBe(401);
      expect(auth.token()).toBe('new');
      expect(navigate).not.toHaveBeenCalled();
    });

    it('ожидающие (не инициатор refresh) получают ошибку повтора без logout', async () => {
      auth.token.set('old');
      const first = call(`${BASE}/api/a`);
      const second = call(`${BASE}/api/b`);
      expectWithToken(`${BASE}/api/a`, 'old').flush(null, UNAUTH);
      expectWithToken(`${BASE}/api/b`, 'old').flush(null, UNAUTH);
      httpMock.expectOne(REFRESH).flush({ token: 'new', user: USER });
      await tick();

      expectWithToken(`${BASE}/api/a`, 'new').flush({ ok: true });
      expectWithToken(`${BASE}/api/b`, 'new').flush(null, { status: 500, statusText: 'Err' });

      expect(first.value).toEqual({ ok: true });
      expect(second.error?.status).toBe(500);
      expect(auth.token()).toBe('new');
      expect(navigate).not.toHaveBeenCalled();
    });
  });
  describe('общий refresh', () => {
    it('отписка инициатора не отменяет refresh: токен сохраняется, следующий 401 не зависает', async () => {
      auth.token.set('old');
      const sub = http.get(`${BASE}/api/a`).subscribe({ error: () => undefined });
      expectWithToken(`${BASE}/api/a`, 'old').flush(null, UNAUTH);
      const refresh = httpMock.expectOne(REFRESH);

      sub.unsubscribe();
      expect(refresh.cancelled).toBe(false);
      refresh.flush({ token: 'new', user: USER });
      await tick();
      expect(auth.token()).toBe('new');

      // Следующий 401 на новом токене снова идёт в refresh, а не ждёт вечно.
      const out = call(`${BASE}/api/b`);
      expectWithToken(`${BASE}/api/b`, 'new').flush(null, UNAUTH);
      httpMock.expectOne(REFRESH).flush({ token: 'newer', user: USER });
      await tick();
      expectWithToken(`${BASE}/api/b`, 'newer').flush({ ok: true });
      expect(out.value).toEqual({ ok: true });
    });

    it('три параллельных 401, refresh не удался: один refresh, один переход на логин', async () => {
      auth.token.set('old');
      const outs = ['a', 'b', 'c'].map((u) => call(`${BASE}/api/${u}`));
      for (const u of ['a', 'b', 'c'])
        expectWithToken(`${BASE}/api/${u}`, 'old').flush(null, UNAUTH);

      httpMock.expectOne(REFRESH).flush(null, UNAUTH);
      await tick();

      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(['/auth/login']);
      expect(outs.map((o) => o.error?.status)).toEqual([401, 401, 401]);
      expect(auth.token()).toBeNull();
    });

    it('поздний 401 на старый токен после обновления: refresh не нужен, повтор с новым', async () => {
      auth.token.set('old');
      const out = call(`${BASE}/api/a`);
      const pending = expectWithToken(`${BASE}/api/a`, 'old');

      auth.token.set('new'); // другой запрос уже успел обновить токен
      pending.flush(null, UNAUTH);

      httpMock.expectNone(REFRESH);
      expectWithToken(`${BASE}/api/a`, 'new').flush({ ok: true });
      expect(out.value).toEqual({ ok: true });
    });
  });

  describe('замок вкладок', () => {
    it('/refresh идёт через navigator.locks, три параллельных 401 берут замок один раз', async () => {
      const request = vi.fn((_name: string, cb: () => Promise<unknown>) => cb());
      vi.stubGlobal('navigator', { locks: { request } });
      auth.token.set('old');

      const calls = [`${BASE}/api/a`, `${BASE}/api/b`, `${BASE}/api/c`].map(call);
      for (const u of ['a', 'b', 'c'])
        expectWithToken(`${BASE}/api/${u}`, 'old').flush(null, UNAUTH);

      await vi
        .waitFor(() => httpMock.expectOne(REFRESH))
        .then((r) => r.flush({ token: 'new', user: USER }));
      await tick();
      for (const u of ['a', 'b', 'c']) expectWithToken(`${BASE}/api/${u}`, 'new').flush({ ok: u });

      expect(request).toHaveBeenCalledTimes(1);
      expect(calls.map((c) => c.value)).toEqual([{ ok: 'a' }, { ok: 'b' }, { ok: 'c' }]);
    });
  });
});
