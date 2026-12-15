import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MemoryStorage, stubWebStorage } from '../testing/memory-storage';
import { AuthFlowService, CODE_COOLDOWN_MS, Flow, SendResult, VerifyResult } from './auth-flow';

const API = '/api/auth';
const URLS: Record<Flow, { send: string; verify: string }> = {
  register: { send: `${API}/send-code`, verify: `${API}/verify-code` },
  reset: { send: `${API}/password-reset/send-code`, verify: `${API}/password-reset/verify-code` },
};
const T0 = new Date('2026-12-15T10:00:00Z').getTime();
describe('AuthFlowService', () => {
  let flows: AuthFlowService;
  let httpMock: HttpTestingController;

  function flush429(url: string, code: string, retryAfter?: string): void {
    httpMock.expectOne(url).flush(
      { error: 'x', code },
      {
        status: 429,
        statusText: 'Too Many Requests',
        headers: retryAfter ? { 'Retry-After': retryAfter } : {},
      },
    );
  }

  function send(flow: Flow, email: string): { result?: SendResult; error?: unknown } {
    const out: { result?: SendResult; error?: unknown } = {};
    flows
      .sendCode(flow, email)
      .subscribe({ next: (r) => (out.result = r), error: (e) => (out.error = e) });
    return out;
  }

  beforeEach(() => {
    stubWebStorage();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(T0);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting()],
    });
    flows = TestBed.inject(AuthFlowService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe.each<Flow>(['register', 'reset'])('sendCode (%s)', (flow) => {
    const url = URLS[flow].send;

    it('шлёт { email }, запоминает адрес и начинает кулдаун 60 с от ответа', () => {
      const out = send(flow, 'x@y.co');
      const req = httpMock.expectOne(url);
      expect(req.request.body).toEqual({ email: 'x@y.co' });
      expect(req.request.withCredentials).toBe(false);
      req.flush({ success: true });

      expect(out.result).toBe('sent');
      expect(flows.state(flow).email()).toBe('x@y.co');
      expect(flows.state(flow).draft()).toBe('x@y.co');
      expect(flows.state(flow).cooldownUntil()).toBe(T0 + CODE_COOLDOWN_MS);
    });

    it('новая отправка сбрасывает подтверждение (токен прежнего кода)', () => {
      flows.state(flow).token.set('old');
      send(flow, 'x@y.co');
      expect(flows.state(flow).token()).toBeNull();
      httpMock.expectOne(url).flush({ success: true });
    });

    it('тот же адрес во время кулдауна: запроса нет, результат «cooldown», отсчёт не сброшен', () => {
      send(flow, 'x@y.co');
      httpMock.expectOne(url).flush({ success: true });
      const until = flows.state(flow).cooldownUntil();

      vi.setSystemTime(T0 + 20_000);
      const out = send(flow, 'x@y.co');

      httpMock.expectNone(url);
      expect(out.result).toBe('cooldown');
      expect(flows.state(flow).cooldownUntil()).toBe(until);
    });

    it('тот же адрес в другом регистре и с пробелами — тот же адрес', () => {
      send(flow, 'x@y.co');
      httpMock.expectOne(url).flush({ success: true });
      const out = send(flow, ' X@Y.co ');
      httpMock.expectNone(url);
      expect(out.result).toBe('cooldown');
    });

    it('тот же адрес, токен подтверждения не трогаем, пока запроса нет', () => {
      send(flow, 'x@y.co');
      httpMock.expectOne(url).flush({ success: true });
      flows.state(flow).token.set('vt');
      send(flow, 'x@y.co');
      expect(flows.state(flow).token()).toBe('vt');
    });

    it('другой адрес во время кулдауна — новый запрос и новый отсчёт', () => {
      send(flow, 'x@y.co');
      httpMock.expectOne(url).flush({ success: true });
      vi.setSystemTime(T0 + 20_000);

      send(flow, 'z@y.co');
      const req = httpMock.expectOne(url);
      expect(req.request.body).toEqual({ email: 'z@y.co' });
      req.flush({ success: true });

      expect(flows.state(flow).email()).toBe('z@y.co');
      expect(flows.state(flow).cooldownUntil()).toBe(T0 + 20_000 + CODE_COOLDOWN_MS);
    });

    it('тот же адрес после конца кулдауна — новый запрос', () => {
      send(flow, 'x@y.co');
      httpMock.expectOne(url).flush({ success: true });
      vi.setSystemTime(T0 + CODE_COOLDOWN_MS + 1);

      send(flow, 'x@y.co');
      httpMock.expectOne(url).flush({ success: true });
    });

    it('429 CODE_COOLDOWN: не ошибка, адрес принят, отсчёт из Retry-After', () => {
      const out = send(flow, 'x@y.co');
      flush429(url, 'CODE_COOLDOWN', '42');

      expect(out.error).toBeUndefined();
      expect(out.result).toBe('cooldown');
      expect(flows.state(flow).email()).toBe('x@y.co');
      expect(flows.state(flow).cooldownUntil()).toBe(T0 + 42_000);
    });

    it('429 CODE_COOLDOWN без Retry-After: запасные 60 с', () => {
      send(flow, 'x@y.co');
      flush429(url, 'CODE_COOLDOWN');
      expect(flows.state(flow).cooldownUntil()).toBe(T0 + CODE_COOLDOWN_MS);
    });

    it.each(['CODE_HOURLY_LIMIT', 'RATE_LIMITED'])(
      '429 %s — ошибка наружу, состояние не меняется',
      (code) => {
        const out = send(flow, 'x@y.co');
        flush429(url, code, '600');

        expect(out.error).toBeTruthy();
        expect(flows.state(flow).email()).toBe('');
        expect(flows.state(flow).cooldownUntil()).toBe(0);
      },
    );

    it('сбой сети: адрес не сохраняется, verify остаётся закрытым', () => {
      const out = send(flow, 'x@y.co');
      httpMock.expectOne(url).error(new ProgressEvent('error'));
      expect(out.error).toBeTruthy();
      expect(flows.state(flow).email()).toBe('');
    });
  });

  describe.each<[Flow, 'verificationToken' | 'resetToken']>([
    ['register', 'verificationToken'],
    ['reset', 'resetToken'],
  ])('verifyCode (%s)', (flow, tokenKey) => {
    const url = URLS[flow].verify;
    beforeEach(() => flows.state(flow).email.set('x@y.co'));

    function verify(code: string): { result?: VerifyResult; error?: unknown } {
      const out: { result?: VerifyResult; error?: unknown } = {};
      flows
        .verifyCode(flow, code)
        .subscribe({ next: (r) => (out.result = r), error: (e) => (out.error = e) });
      return out;
    }

    it('шлёт email из состояния и код; токен кладёт в память', () => {
      const out = verify('12345678');
      const req = httpMock.expectOne(url);
      expect(req.request.body).toEqual({ email: 'x@y.co', code: '12345678' });
      req.flush({ verified: true, [tokenKey]: 'TOKEN' });

      expect(out.result).toEqual({ verified: true });
      expect(flows.state(flow).token()).toBe('TOKEN');
    });

    it.each([
      ['invalid', 'invalid'],
      ['attempts_exceeded', 'attempts_exceeded'],
      [undefined, 'invalid'],
      ['чужая причина', 'invalid'],
    ])('verified:false, reason=%s -> %s, токен сброшен', (reason, expected) => {
      flows.state(flow).token.set('stale');
      const out = verify('12345678');
      httpMock.expectOne(url).flush({ verified: false, reason });

      expect(out.result).toEqual({ verified: false, reason: expected });
      expect(flows.state(flow).token()).toBeNull();
    });

    it('verified:true без токена — сбой, а не «подтверждено»', () => {
      const out = verify('12345678');
      httpMock.expectOne(url).flush({ verified: true });
      expect(out.error).toBeTruthy();
      expect(flows.state(flow).token()).toBeNull();
    });

    it('токен другого флоу в ответе игнорируется', () => {
      const other = tokenKey === 'resetToken' ? 'verificationToken' : 'resetToken';
      const out = verify('12345678');
      httpMock.expectOne(url).flush({ verified: true, [other]: 'WRONG' });
      expect(out.error).toBeTruthy();
      expect(flows.state(flow).token()).toBeNull();
    });
  });

  describe('флоу не пересекаются', () => {
    it('сброс не открывает регистрацию и наоборот', () => {
      send('reset', 'r@y.co');
      httpMock.expectOne(URLS.reset.send).flush({ success: true });
      flows.verifyCode('reset', '12345678').subscribe();
      httpMock.expectOne(URLS.reset.verify).flush({ verified: true, resetToken: 'RT' });

      expect(flows.register.email()).toBe('');
      expect(flows.register.token()).toBeNull();
      expect(flows.register.cooldownUntil()).toBe(0);
      expect(flows.reset.token()).toBe('RT');
    });

    it('кулдаун регистрации не мешает отправке кода сброса на тот же адрес', () => {
      send('register', 'x@y.co');
      httpMock.expectOne(URLS.register.send).flush({ success: true });

      send('reset', 'x@y.co');
      httpMock.expectOne(URLS.reset.send).flush({ success: true });
    });
  });

  describe('resetPassword', () => {
    beforeEach(() => {
      flows.reset.email.set('x@y.co');
      flows.reset.token.set('RT');
      flows.reset.cooldownUntil.set(T0 + 30_000);
    });

    it('шлёт email, resetToken и пароль; успех очищает флоу и отдаёт email логину один раз', () => {
      let done = false;
      flows.resetPassword('new password').subscribe(() => (done = true));
      const req = httpMock.expectOne(`${API}/password-reset`);
      expect(req.request.body).toEqual({
        email: 'x@y.co',
        resetToken: 'RT',
        password: 'new password',
      });
      expect(req.request.withCredentials).toBe(false);
      req.flush({ success: true });

      expect(done).toBe(true);
      expect(flows.reset.email()).toBe('');
      expect(flows.reset.token()).toBeNull();
      expect(flows.reset.cooldownUntil()).toBe(0);
      expect(flows.takeLoginEmail()).toBe('x@y.co');
      expect(flows.takeLoginEmail()).toBe('');
    });

    it('ошибка не очищает состояние (слабый пароль не тратит токен)', () => {
      flows.resetPassword('qwerty123').subscribe({ error: () => undefined });
      httpMock
        .expectOne(`${API}/password-reset`)
        .flush(
          { error: 'x', code: 'PASSWORD_TOO_COMMON' },
          { status: 400, statusText: 'Bad Request' },
        );
      expect(flows.reset.token()).toBe('RT');
      expect(flows.reset.email()).toBe('x@y.co');
    });
  });

  it('токены и адреса не попадают в хранилища', () => {
    send('reset', 'x@y.co');
    httpMock.expectOne(URLS.reset.send).flush({ success: true });
    flows.verifyCode('reset', '12345678').subscribe();
    httpMock.expectOne(URLS.reset.verify).flush({ verified: true, resetToken: 'SECRET-RT' });
    send('register', 'a@b.co');
    httpMock.expectOne(URLS.register.send).flush({ success: true });
    flows.verifyCode('register', '123456').subscribe();
    httpMock
      .expectOne(URLS.register.verify)
      .flush({ verified: true, verificationToken: 'SECRET-VT' });

    const dump =
      JSON.stringify((localStorage as MemoryStorage).dump()) +
      JSON.stringify((sessionStorage as MemoryStorage).dump());
    expect(dump).not.toContain('SECRET');
    expect(dump).not.toContain('@');
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

  it('clearAll очищает оба флоу и email для логина', () => {
    flows.register.email.set('a@b.co');
    flows.reset.token.set('RT');
    flows.setLoginEmail('l@b.co');
    flows.clearAll();
    expect(flows.register.email()).toBe('');
    expect(flows.reset.token()).toBeNull();
    expect(flows.takeLoginEmail()).toBe('');
  });
});
