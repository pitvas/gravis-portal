import { TestBed } from '@angular/core/testing';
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

const BASE = 'http://localhost:3000';
const REFRESH = `${BASE}/api/auth/refresh`;
const USER: AuthUser = { id: 'u1', email: 'a@b.co', firstName: 'Ann', lastName: 'Lee' };
const UNAUTH = { status: 401, statusText: 'Unauthorized' };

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
    it('добавляется к защищённому запросу при наличии токена', () => {
      auth.token.set('tok');
      call(`${BASE}/api/categories`);
      const req = httpMock.expectOne(`${BASE}/api/categories`);
      expect(req.request.headers.get('Authorization')).toBe('Bearer tok');
      req.flush({});
    });

    it('не добавляется без токена', () => {
      call(`${BASE}/api/categories`);
      const req = httpMock.expectOne(`${BASE}/api/categories`);
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush({});
    });

    it('не добавляется к /api/auth/* даже с токеном', () => {
      auth.token.set('tok');
      http.post(`${BASE}/api/auth/login`, {}).subscribe();
      const req = httpMock.expectOne(`${BASE}/api/auth/login`);
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush({});
    });
  });

  describe('401 на защищённом запросе', () => {
    it('один /refresh, повтор с новым токеном, вызывающий получает повторный ответ', () => {
      auth.token.set('old');
      const out = call(`${BASE}/api/cards/1`);

      httpMock.expectOne(`${BASE}/api/cards/1`).flush(null, UNAUTH);

      const refresh = httpMock.expectOne(REFRESH);
      expect(refresh.request.method).toBe('POST');
      expect(refresh.request.withCredentials).toBe(true);
      expect(refresh.request.headers.has('Authorization')).toBe(false);
      refresh.flush({ token: 'new', user: USER });

      expect(auth.token()).toBe('new');
      expect(auth.currentUser()).toEqual(USER);
      expectWithToken(`${BASE}/api/cards/1`, 'new').flush({ ok: 1 });

      expect(out.value).toEqual({ ok: 1 });
      expect(out.error).toBeUndefined();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('гонка: 3 параллельных 401 дают ровно ОДИН /refresh, все три повторены и успешны', () => {
      auth.token.set('old');
      const urls = ['a', 'b', 'c'].map((p) => `${BASE}/api/${p}`);
      const outs = urls.map(call);

      for (const url of urls) {
        expectWithToken(url, 'old').flush(null, UNAUTH);
      }

      // Ровно один refresh (expectOne упадёт, если их два).
      httpMock.expectOne(REFRESH).flush({ token: 'new', user: USER });

      urls.forEach((url, i) => expectWithToken(url, 'new').flush({ i }));

      outs.forEach((out, i) => {
        expect(out.value).toEqual({ i });
        expect(out.error).toBeUndefined();
      });
      expect(navigate).not.toHaveBeenCalled();
    });

    it('после завершённого refresh следующий 401 запускает новый refresh (лок снят)', () => {
      auth.token.set('t0');
      const first = call(`${BASE}/api/x`);
      httpMock.expectOne(`${BASE}/api/x`).flush(null, UNAUTH);
      httpMock.expectOne(REFRESH).flush({ token: 't1', user: USER });
      expectWithToken(`${BASE}/api/x`, 't1').flush('ok1');
      expect(first.value).toBe('ok1');

      const second = call(`${BASE}/api/y`);
      expectWithToken(`${BASE}/api/y`, 't1').flush(null, UNAUTH);
      httpMock.expectOne(REFRESH).flush({ token: 't2', user: USER });
      expectWithToken(`${BASE}/api/y`, 't2').flush('ok2');
      expect(second.value).toBe('ok2');
    });
  });

  describe('refresh не удался', () => {
    it('clearSession, редирект на /auth/login, исходный запрос завершается ошибкой', () => {
      auth.setAccessToken('old', USER);
      const out = call(`${BASE}/api/cards/1`);

      httpMock.expectOne(`${BASE}/api/cards/1`).flush(null, UNAUTH);
      httpMock.expectOne(REFRESH).flush(null, UNAUTH);

      expect(out.done).toBe(true);
      expect(out.error?.status).toBe(401);
      expect(auth.token()).toBeNull();
      expect(auth.currentUser()).toBeNull();
      expect(localStorage.getItem('gravis.user')).toBeNull();
      expect(navigate).toHaveBeenCalledWith(['/auth/login']);
    });

    it('3 параллельных запроса: один refresh, все три завершаются ошибкой (никто не виснет)', () => {
      auth.token.set('old');
      const urls = ['a', 'b', 'c'].map((p) => `${BASE}/api/${p}`);
      const outs = urls.map(call);

      for (const url of urls) {
        expectWithToken(url, 'old').flush(null, UNAUTH);
      }
      httpMock.expectOne(REFRESH).flush(null, { status: 401, statusText: 'Unauthorized' });

      outs.forEach((out) => {
        expect(out.done).toBe(true);
        expect(out.error?.status).toBe(401);
      });
      expect(auth.token()).toBeNull();
      expect(navigate).toHaveBeenCalledTimes(1);
    });

    it('сетевая ошибка refresh тоже разлогинивает', () => {
      auth.token.set('old');
      const out = call(`${BASE}/api/a`);
      httpMock.expectOne(`${BASE}/api/a`).flush(null, UNAUTH);
      httpMock.expectOne(REFRESH).error(new ProgressEvent('error'));

      expect(out.done).toBe(true);
      expect(auth.token()).toBeNull();
      expect(navigate).toHaveBeenCalledWith(['/auth/login']);
    });
  });

  describe('ошибки, которые не трогаем', () => {
    it('401 на самом /api/auth/* пробрасывается без refresh', () => {
      auth.token.set('tok');
      let status = 0;
      http.post(`${BASE}/api/auth/login`, {}).subscribe({ error: (e) => (status = e.status) });
      httpMock.expectOne(`${BASE}/api/auth/login`).flush(null, UNAUTH);

      httpMock.expectNone(REFRESH);
      expect(status).toBe(401);
      expect(auth.token()).toBe('tok');
      expect(navigate).not.toHaveBeenCalled();
    });

    it.each([400, 403, 404, 500])('%i пробрасывается без refresh и без logout', (code) => {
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
    it.each([500, 404])('ошибка %i повтора пробрасывается вызывающему, сессия остаётся', (code) => {
      auth.token.set('old');
      const out = call(`${BASE}/api/a`);
      httpMock.expectOne(`${BASE}/api/a`).flush(null, UNAUTH);
      httpMock.expectOne(REFRESH).flush({ token: 'new', user: USER });
      expectWithToken(`${BASE}/api/a`, 'new').flush(null, { status: code, statusText: 'Err' });

      expect(out.error?.status).toBe(code);
      expect(auth.token()).toBe('new');
      expect(navigate).not.toHaveBeenCalled();
    });

    it('повтор снова вернул 401: ровно один /refresh, без цикла, ошибка уходит вызывающему', () => {
      auth.token.set('old');
      const out = call(`${BASE}/api/a`);
      httpMock.expectOne(`${BASE}/api/a`).flush(null, UNAUTH);
      httpMock.expectOne(REFRESH).flush({ token: 'new', user: USER });
      expectWithToken(`${BASE}/api/a`, 'new').flush(null, UNAUTH);

      httpMock.expectNone(REFRESH);
      expect(out.done).toBe(true);
      expect(out.error?.status).toBe(401);
      expect(auth.token()).toBe('new');
      expect(navigate).not.toHaveBeenCalled();
    });

    it('ожидающие (не инициатор refresh) получают ошибку повтора без logout', () => {
      auth.token.set('old');
      const first = call(`${BASE}/api/a`);
      const second = call(`${BASE}/api/b`);
      expectWithToken(`${BASE}/api/a`, 'old').flush(null, UNAUTH);
      expectWithToken(`${BASE}/api/b`, 'old').flush(null, UNAUTH);
      httpMock.expectOne(REFRESH).flush({ token: 'new', user: USER });

      expectWithToken(`${BASE}/api/a`, 'new').flush({ ok: true });
      expectWithToken(`${BASE}/api/b`, 'new').flush(null, { status: 500, statusText: 'Err' });

      expect(first.value).toEqual({ ok: true });
      expect(second.error?.status).toBe(500);
      expect(auth.token()).toBe('new');
      expect(navigate).not.toHaveBeenCalled();
    });
  });
});
