import { TestBed } from '@angular/core/testing';
import { lastValueFrom } from 'rxjs';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthService, AuthUser } from './auth';
import { stubWebStorage } from '../testing/memory-storage';

const API = '/api/auth';
const USER: AuthUser = { id: 'u1', email: 'a@b.co', firstName: 'Ann', lastName: 'Lee' };
const DEMO_USER: AuthUser = {
  id: 'd1',
  email: 'demo-1@demo.invalid',
  firstName: 'Demo',
  lastName: 'User',
  demoExpiresAt: '2026-12-17T10:00:00.000Z',
};
const UNAUTHORIZED = { status: 401, statusText: 'Unauthorized' };

describe('AuthService: демо', () => {
  let http: HttpTestingController;

  function setup(): AuthService {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    return TestBed.inject(AuthService);
  }

  beforeEach(() => stubWebStorage());
  afterEach(() => {
    http.verify();
    vi.unstubAllGlobals();
  });

  describe('startDemo', () => {
    it('один POST /api/auth/demo с пустым телом; успех кладёт сессию как login()', () => {
      const auth = setup();
      auth.startDemo().subscribe();
      const req = http.expectOne(`${API}/demo`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body ?? {}).toEqual({});
      req.flush({ token: 'demo-tok', user: DEMO_USER });

      expect(auth.token()).toBe('demo-tok');
      expect(auth.currentUser()).toEqual(DEMO_USER);
      expect(auth.isAuthenticated()).toBe(true);
      expect(JSON.parse(localStorage.getItem('gravis.user')!)).toEqual(DEMO_USER);
    });

    it('isDemo: есть demoExpiresAt в профиле; у обычного аккаунта и без профиля — нет', () => {
      const auth = setup();
      expect(auth.isDemo()).toBe(false);
      auth.setAccessToken('t', USER);
      expect(auth.isDemo()).toBe(false);
      auth.setAccessToken('t', DEMO_USER);
      expect(auth.isDemo()).toBe(true);
      auth.clearSession();
      expect(auth.isDemo()).toBe(false);
    });

    it('ошибка уходит вызывающему, сессии нет', async () => {
      const auth = setup();
      const result = lastValueFrom(auth.startDemo()).catch((err) => err);
      http
        .expectOne(`${API}/demo`)
        .flush({ code: 'DEMO_BUSY' }, { status: 429, statusText: 'Too Many Requests' });
      expect((await result).error.code).toBe('DEMO_BUSY');
      expect(auth.token()).toBeNull();
    });
  });

  describe('init: конец демо при старте', () => {
    // Старт приложения: тихий /refresh отвечает 401 (cookie нет или демо кончилось).
    const initWith401 = async (auth: AuthService) => {
      const done = lastValueFrom(auth.init(), { defaultValue: undefined });
      http.expectOne(`${API}/refresh`).flush({}, UNAUTHORIZED);
      await done;
    };

    it('401, а кэш профиля в localStorage — демо: флаги конца демо', async () => {
      localStorage.setItem('gravis.user', JSON.stringify(DEMO_USER));
      const auth = setup();
      await initWith401(auth);
      expect(auth.demoEnded()).toBe(true);
      expect(auth.sessionExpired()).toBe(true);
      expect(auth.currentUser()).toBeNull();
      expect(localStorage.getItem('gravis.user')).toBeNull();
    });

    it('401, а профиль в памяти — демо: то же', async () => {
      const auth = setup();
      auth.setAccessToken('t', DEMO_USER);
      localStorage.removeItem('gravis.user');
      await initWith401(auth);
      expect(auth.demoEnded()).toBe(true);
    });

    it('обычный аккаунт без cookie: сообщения по-прежнему нет', async () => {
      localStorage.setItem('gravis.user', JSON.stringify(USER));
      const auth = setup();
      await initWith401(auth);
      expect(auth.demoEnded()).toBe(false);
      expect(auth.sessionExpired()).toBe(false);
    });

    it('сетевой сбой — не конец демо', async () => {
      localStorage.setItem('gravis.user', JSON.stringify(DEMO_USER));
      const auth = setup();
      const done = lastValueFrom(auth.init(), { defaultValue: undefined });
      http.expectOne(`${API}/refresh`).error(new ProgressEvent('error'));
      await done;
      expect(auth.demoEnded()).toBe(false);
      expect(auth.sessionExpired()).toBe(false);
    });

    it('успех: демо продолжается, профиль с demoExpiresAt', async () => {
      localStorage.setItem('gravis.user', JSON.stringify(DEMO_USER));
      const auth = setup();
      const done = lastValueFrom(auth.init(), { defaultValue: undefined });
      http.expectOne(`${API}/refresh`).flush({ token: 'n', user: DEMO_USER });
      await done;
      expect(auth.isDemo()).toBe(true);
      expect(auth.demoEnded()).toBe(false);
    });
  });
});
