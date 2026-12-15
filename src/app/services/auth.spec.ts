import { TestBed } from '@angular/core/testing';
import { lastValueFrom } from 'rxjs';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthService, AuthResponse, AuthUser, REFRESH_TIMEOUT_MS } from './auth';
import { AuthFlowService } from './auth-flow';
import { fakeLocks } from '../testing/fake-locks';
import { MemoryStorage, stubWebStorage } from '../testing/memory-storage';

const API = '/api/auth';
const USER: AuthUser = { id: 'u1', email: 'a@b.co', firstName: 'Ann', lastName: 'Lee' };
const SESSION: AuthResponse = { token: 'access-1', user: USER };

// init() возвращает холодный Observable: подписываемся сразу и ждём complete, как provideAppInitializer.
const initDone = (auth: AuthService): Promise<void> =>
  lastValueFrom(auth.init(), { defaultValue: undefined });

describe('AuthService', () => {
  let httpMock: HttpTestingController;

  function setup(): AuthService {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting()],
    });
    httpMock = TestBed.inject(HttpTestingController);
    return TestBed.inject(AuthService);
  }

  beforeEach(() => stubWebStorage());

  afterEach(() => {
    httpMock.verify();
    vi.unstubAllGlobals();
  });

  describe('register', () => {
    const details = { firstName: 'Ann', lastName: 'Lee', password: 'password1' };

    // Подтверждённое состояние флоу регистрации, как после шагов email и verify.
    function verified(): AuthFlowService {
      const flows = TestBed.inject(AuthFlowService);
      flows.register.email.set('x@y.co');
      flows.register.token.set('vt');
      return flows;
    }

    it('отправляет email из флоу и verificationToken', () => {
      const auth = setup();
      verified();

      auth.register(details).subscribe();
      const req = httpMock.expectOne(`${API}/register`);
      expect(req.request.body).toEqual({ email: 'x@y.co', ...details, verificationToken: 'vt' });
      expect(req.request.withCredentials).toBe(false);
      req.flush(SESSION);
    });

    it('без токена запрос не уходит (старого API без токена больше нет)', () => {
      const auth = setup();
      TestBed.inject(AuthFlowService).register.email.set('x@y.co');
      let failed = false;

      auth.register(details).subscribe({ error: () => (failed = true) });

      httpMock.expectNone(`${API}/register`);
      expect(failed).toBe(true);
    });

    it('успех: token в памяти, user в localStorage, состояние регистрации очищено', () => {
      const auth = setup();
      const flows = verified();

      auth.register(details).subscribe();
      httpMock.expectOne(`${API}/register`).flush(SESSION);

      expect(auth.token()).toBe('access-1');
      expect(auth.isAuthenticated()).toBe(true);
      expect(auth.currentUser()).toEqual(USER);
      expect(JSON.parse(localStorage.getItem('gravis.user')!)).toEqual(USER);
      expect(flows.register.email()).toBe('');
      expect(flows.register.token()).toBeNull();
    });

    it('ошибка 409: сессия не создаётся, состояние регистрации сохраняется', () => {
      const auth = setup();
      const flows = verified();
      let status = 0;

      auth.register(details).subscribe({ error: (e) => (status = e.status) });
      httpMock
        .expectOne(`${API}/register`)
        .flush({ error: 'Email already registered' }, { status: 409, statusText: 'Conflict' });

      expect(status).toBe(409);
      expect(auth.token()).toBeNull();
      expect(flows.register.email()).toBe('x@y.co');
      expect(flows.register.token()).toBe('vt');
    });
  });

  describe('login', () => {
    it('шлёт email/password и сохраняет сессию', () => {
      const auth = setup();

      auth.login('a@b.co', 'pw').subscribe();
      const req = httpMock.expectOne(`${API}/login`);
      expect(req.request.body).toEqual({ email: 'a@b.co', password: 'pw' });
      expect(req.request.withCredentials).toBe(false);
      req.flush(SESSION);

      expect(auth.token()).toBe('access-1');
      expect(JSON.parse(localStorage.getItem('gravis.user')!)).toEqual(USER);
    });

    it('ошибка 401: токен не появляется', () => {
      const auth = setup();
      let failed = false;

      auth.login('a@b.co', 'bad').subscribe({ error: () => (failed = true) });
      httpMock
        .expectOne(`${API}/login`)
        .flush({ error: 'Invalid credentials' }, { status: 401, statusText: 'Unauthorized' });

      expect(failed).toBe(true);
      expect(auth.token()).toBeNull();
      expect(localStorage.getItem('gravis.user')).toBeNull();
    });
  });

  describe('logout', () => {
    function loggedIn(auth: AuthService): void {
      auth.setAccessToken('t', USER);
      TestBed.inject(AuthFlowService).register.email.set('p@q.co');
    }

    it('POST /logout, затем сессия очищена', () => {
      const auth = setup();
      loggedIn(auth);

      auth.logout().subscribe();
      const req = httpMock.expectOne(`${API}/logout`);
      expect(req.request.method).toBe('POST');
      expect(req.request.withCredentials).toBe(false);
      req.flush({ success: true });

      expect(auth.token()).toBeNull();
      expect(auth.currentUser()).toBeNull();
      expect(localStorage.getItem('gravis.user')).toBeNull();
    });

    it('сессия очищена, даже если запрос упал', () => {
      const auth = setup();
      loggedIn(auth);
      let failed = false;

      auth.logout().subscribe({ error: () => (failed = true) });
      httpMock.expectOne(`${API}/logout`).flush(null, { status: 500, statusText: 'Server Error' });

      expect(failed).toBe(true);
      expect(auth.token()).toBeNull();
      expect(auth.currentUser()).toBeNull();
      expect(TestBed.inject(AuthFlowService).register.email()).toBe('');
      expect(localStorage.getItem('gravis.user')).toBeNull();
    });
  });

  describe('clearSession / setAccessToken', () => {
    it('setAccessToken обновляет токен, профиль и кэш в localStorage', () => {
      const auth = setup();
      auth.setAccessToken('t2', USER);
      expect(auth.token()).toBe('t2');
      expect(auth.currentUser()).toEqual(USER);
      expect(JSON.parse(localStorage.getItem('gravis.user')!)).toEqual(USER);
    });

    it('clearSession сбрасывает сессию и состояние обоих флоу, включая токены', () => {
      const auth = setup();
      const flows = TestBed.inject(AuthFlowService);
      auth.setAccessToken('t', USER);
      flows.register.email.set('p@q.co');
      flows.register.token.set('vt');
      flows.reset.email.set('r@q.co');
      flows.reset.token.set('rt');
      flows.reset.cooldownUntil.set(Date.now() + 60_000);

      auth.clearSession();

      expect(auth.token()).toBeNull();
      expect(auth.isAuthenticated()).toBe(false);
      expect(auth.currentUser()).toBeNull();
      expect(flows.register.email()).toBe('');
      expect(flows.register.token()).toBeNull();
      expect(flows.reset.email()).toBe('');
      expect(flows.reset.token()).toBeNull();
      expect(flows.reset.cooldownUntil()).toBe(0);
      expect(localStorage.getItem('gravis.user')).toBeNull();
    });
  });

  describe('init (тихий refresh при старте)', () => {
    it('200: восстанавливает токен и профиль, init() завершается', async () => {
      const auth = setup();
      const done = initDone(auth);

      const req = httpMock.expectOne(`${API}/refresh`);
      expect(req.request.method).toBe('POST');
      expect(req.request.withCredentials).toBe(false);
      req.flush(SESSION);
      await done;

      expect(auth.token()).toBe('access-1');
      expect(auth.currentUser()).toEqual(USER);
      expect(JSON.parse(localStorage.getItem('gravis.user')!)).toEqual(USER);
    });

    it('401: init() всё равно завершается, сессия очищена (в т.ч. кэш профиля)', async () => {
      localStorage.setItem('gravis.user', JSON.stringify(USER));
      const auth = setup();
      const done = initDone(auth);

      httpMock
        .expectOne(`${API}/refresh`)
        .flush({ error: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
      await expect(done).resolves.toBeUndefined();

      expect(auth.token()).toBeNull();
      expect(auth.currentUser()).toBeNull();
      expect(localStorage.getItem('gravis.user')).toBeNull();
    });

    it('200: удаляет устаревший ключ gravis.token', async () => {
      localStorage.setItem('gravis.token', 'stale.jwt');
      const auth = setup();
      const done = initDone(auth);
      httpMock.expectOne(`${API}/refresh`).flush(SESSION);
      await done;

      expect(localStorage.getItem('gravis.token')).toBeNull();
      expect(JSON.parse(localStorage.getItem('gravis.user')!)).toEqual(USER);
    });

    it('401: удаляет устаревший ключ gravis.token', async () => {
      localStorage.setItem('gravis.token', 'stale.jwt');
      const auth = setup();
      const done = initDone(auth);
      httpMock
        .expectOne(`${API}/refresh`)
        .flush({ error: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
      await done;

      expect(localStorage.getItem('gravis.token')).toBeNull();
    });

    it('сетевая ошибка: init() завершается', async () => {
      const auth = setup();
      const done = initDone(auth);
      httpMock.expectOne(`${API}/refresh`).error(new ProgressEvent('error'));
      await expect(done).resolves.toBeUndefined();
      expect(auth.token()).toBeNull();
    });
    it('Observable холодный: без подписки нет ни запроса, ни побочных эффектов', () => {
      localStorage.setItem('gravis.token', 'stale.jwt');
      const auth = setup();
      auth.init();
      httpMock.expectNone(`${API}/refresh`);
      expect(localStorage.getItem('gravis.token')).toBe('stale.jwt');
    });

    it('200: complete после значения; 401 и сеть: complete без ошибки', async () => {
      const auth = setup();
      const events: string[] = [];
      const run = () =>
        auth.init().subscribe({
          next: () => events.push('next'),
          error: () => events.push('error'),
          complete: () => events.push('complete'),
        });

      run();
      httpMock.expectOne(`${API}/refresh`).flush(SESSION);
      await vi.waitFor(() => expect(events).toEqual(['next', 'complete']));

      events.length = 0;
      run();
      httpMock
        .expectOne(`${API}/refresh`)
        .flush({ error: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
      await vi.waitFor(() => expect(events).toEqual(['complete']));

      events.length = 0;
      run();
      httpMock.expectOne(`${API}/refresh`).error(new ProgressEvent('error'));
      await vi.waitFor(() => expect(events).toEqual(['complete']));
    });
  });

  describe('refresh под замком вкладок (Web Locks)', () => {
    const REFRESH = `${API}/refresh`;
    const UNAUTH = { status: 401, statusText: 'Unauthorized' };

    const nextRefresh = () => vi.waitFor(() => httpMock.expectOne(REFRESH));
    const tick = () => new Promise((r) => setTimeout(r, 0));

    it('refresh идёт внутри navigator.locks.request, запрос стартует только под замком', async () => {
      const locks = fakeLocks();
      vi.stubGlobal('navigator', { locks });
      const auth = setup();

      auth.refresh().subscribe();
      const req = await nextRefresh();

      expect(locks.names).toEqual(['gravis.auth.refresh']);
      expect(locks.isHeld()).toBe(true);
      req.flush(SESSION);
      await tick();

      expect(auth.token()).toBe('access-1');
      expect(auth.currentUser()).toEqual(USER);
      expect(locks.isHeld()).toBe(false);
    });

    it('init() тоже идёт через замок', async () => {
      const locks = fakeLocks();
      vi.stubGlobal('navigator', { locks });
      const auth = setup();

      const done = initDone(auth);
      (await nextRefresh()).flush(SESSION);
      await done;

      expect(locks.request).toHaveBeenCalledTimes(1);
      expect(auth.token()).toBe('access-1');
    });

    it('без navigator.locks запрос уходит сразу и без замка', () => {
      vi.stubGlobal('navigator', {});
      const auth = setup();

      auth.refresh().subscribe();
      httpMock.expectOne(REFRESH).flush(SESSION);

      expect(auth.token()).toBe('access-1');
    });

    it('ошибка запроса освобождает замок: следующий refresh выполняется', async () => {
      const locks = fakeLocks();
      vi.stubGlobal('navigator', { locks });
      const auth = setup();
      let failed = false;

      auth.refresh().subscribe({ error: () => (failed = true) });
      (await nextRefresh()).flush(null, UNAUTH);
      await tick();
      expect(failed).toBe(true);
      expect(locks.isHeld()).toBe(false);

      auth.refresh().subscribe();
      (await nextRefresh()).flush(SESSION);
      expect(auth.token()).toBe('access-1');
    });

    it('два одновременных вызова в одной вкладке делят один запрос', async () => {
      vi.stubGlobal('navigator', { locks: fakeLocks() });
      const auth = setup();
      const tokens: string[] = [];

      auth.refresh().subscribe((r) => tokens.push(r.token));
      auth.refresh().subscribe((r) => tokens.push(r.token));

      (await nextRefresh()).flush(SESSION);
      await tick();

      expect(httpMock.match(REFRESH)).toHaveLength(0);
      expect(tokens).toEqual(['access-1', 'access-1']);
    });

    it('после завершения следующий вызов шлёт новый запрос', async () => {
      vi.stubGlobal('navigator', { locks: fakeLocks() });
      const auth = setup();

      auth.refresh().subscribe();
      (await nextRefresh()).flush(SESSION);
      await tick();
      auth.refresh().subscribe();
      (await nextRefresh()).flush({ token: 'access-2', user: USER });
      await tick();

      expect(auth.token()).toBe('access-2');
    });

    it('замок занят другой вкладкой: запрос уходит только после её освобождения', async () => {
      const locks = fakeLocks();
      vi.stubGlobal('navigator', { locks });
      const auth = setup();
      let freeOtherTab!: () => void;
      void locks.request('gravis.auth.refresh', () => new Promise<void>((r) => (freeOtherTab = r)));
      await tick();

      auth.refresh().subscribe();
      await tick();
      expect(httpMock.match(REFRESH)).toHaveLength(0);

      freeOtherTab();
      (await nextRefresh()).flush(SESSION);
      expect(auth.token()).toBe('access-1');
    });

    it('зависший запрос по таймауту отменяется и отпускает замок', async () => {
      vi.useFakeTimers();
      try {
        const locks = fakeLocks();
        vi.stubGlobal('navigator', { locks });
        const auth = setup();
        let error: { name?: string } | undefined;

        auth.refresh().subscribe({ error: (e) => (error = e) });
        await vi.advanceTimersByTimeAsync(0);
        const req = httpMock.expectOne(REFRESH);

        await vi.advanceTimersByTimeAsync(REFRESH_TIMEOUT_MS);

        expect(error?.name).toBe('TimeoutError');
        expect(req.cancelled).toBe(true);
        expect(locks.isHeld()).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('отписка подписчика не отменяет запрос: токен сохраняется, замок освобождается', async () => {
      const locks = fakeLocks();
      vi.stubGlobal('navigator', { locks });
      const auth = setup();

      const sub = auth.refresh().subscribe();
      const req = await nextRefresh();
      sub.unsubscribe();
      await tick();
      expect(req.cancelled).toBe(false);
      expect(locks.isHeld()).toBe(true);

      req.flush(SESSION);
      await tick();

      expect(auth.token()).toBe('access-1');
      expect(locks.isHeld()).toBe(false);
    });

    it('без замка отписка тоже не отменяет запрос', () => {
      vi.stubGlobal('navigator', {});
      const auth = setup();

      auth.refresh().subscribe().unsubscribe();
      const req = httpMock.expectOne(REFRESH);
      expect(req.cancelled).toBe(false);
      req.flush(SESSION);

      expect(auth.token()).toBe('access-1');
    });
  });

  describe('currentUser из localStorage', () => {
    it('читает закэшированный профиль, токена при этом нет', () => {
      localStorage.setItem('gravis.user', JSON.stringify(USER));
      const auth = setup();
      expect(auth.currentUser()).toEqual(USER);
      expect(auth.isAuthenticated()).toBe(false);
    });

    it('битый JSON -> null без исключения', () => {
      localStorage.setItem('gravis.user', '{not json');
      const auth = setup();
      expect(auth.currentUser()).toBeNull();
    });

    it('пустой localStorage -> null', () => {
      expect(setup().currentUser()).toBeNull();
    });
  });

  describe('токены только в памяти (критерий: не в localStorage/sessionStorage)', () => {
    it('access и verificationToken не попадают в хранилища на всём флоу регистрации', () => {
      const auth = setup();
      const flows = TestBed.inject(AuthFlowService);
      flows.sendCode('register', 'x@y.co').subscribe();
      httpMock.expectOne(`${API}/send-code`).flush({ success: true });
      flows.verifyCode('register', '123456').subscribe();
      httpMock
        .expectOne(`${API}/verify-code`)
        .flush({ verified: true, verificationToken: 'SECRET-VT' });
      auth.register({ firstName: 'A', lastName: 'B', password: 'password1' }).subscribe();
      httpMock.expectOne(`${API}/register`).flush({ token: 'SECRET-ACCESS', user: USER });
      auth.setAccessToken('SECRET-ACCESS-2', USER);

      const dump =
        JSON.stringify((localStorage as MemoryStorage).dump()) +
        JSON.stringify((sessionStorage as MemoryStorage).dump());
      expect(dump).not.toContain('SECRET');
      expect(sessionStorage.length).toBe(0);
      expect(localStorage.length).toBe(1);
      expect(localStorage.key(0)).toBe('gravis.user');
    });
  });
});
