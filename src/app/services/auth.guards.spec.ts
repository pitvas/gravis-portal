import { TestBed } from '@angular/core/testing';
import {
  provideRouter,
  Router,
  UrlTree,
  ActivatedRouteSnapshot,
  RouterStateSnapshot,
} from '@angular/router';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { stubWebStorage } from '../testing/memory-storage';
import { AuthService } from './auth';
import { authGuard, publicGuard, pendingEmailGuard, verifiedGuard } from './auth.guards';
import { AuthFlowService, Flow } from './auth-flow';

describe('auth guards', () => {
  let auth: AuthService;
  let flows: AuthFlowService;
  let router: Router;

  beforeEach(() => {
    stubWebStorage();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withXhr()), provideHttpClientTesting()],
    });
    auth = TestBed.inject(AuthService);
    flows = TestBed.inject(AuthFlowService);
    router = TestBed.inject(Router);
  });

  afterEach(() => vi.unstubAllGlobals());

  function run(guard: typeof authGuard, data: Record<string, unknown> = {}) {
    return TestBed.runInInjectionContext(() =>
      guard({ data } as unknown as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
  }

  const runFlow = (guard: typeof authGuard, flow: Flow) => run(guard, { flow });

  function expectRedirect(result: unknown, url: string): void {
    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe(url);
  }

  describe('authGuard', () => {
    it('без токена -> /auth/login', () => {
      expectRedirect(run(authGuard), '/auth/login');
    });

    it('с токеном пропускает', () => {
      auth.token.set('t');
      expect(run(authGuard)).toBe(true);
    });

    it('кэш профиля в localStorage без токена не считается авторизацией', () => {
      auth.currentUser.set({ id: '1', email: 'a@b.co', firstName: 'A', lastName: 'B' });
      expectRedirect(run(authGuard), '/auth/login');
    });
  });

  describe('publicGuard', () => {
    it('без токена пропускает', () => {
      expect(run(publicGuard)).toBe(true);
    });

    it('с токеном -> /category', () => {
      auth.token.set('t');
      expectRedirect(run(publicGuard), '/category');
    });
  });

  describe.each<[Flow, string]>([
    ['register', '/auth/register/email'],
    ['reset', '/auth/reset/email'],
  ])(
    'pendingEmailGuard (%s): verify требует только адрес, на который ушёл код',
    (flow, emailUrl) => {
      it('без адреса -> шаг email', () => {
        expectRedirect(runFlow(pendingEmailGuard, flow), emailUrl);
      });

      it('с адресом пропускает, токен не нужен', () => {
        flows.state(flow).email.set('x@y.co');
        expect(runFlow(pendingEmailGuard, flow)).toBe(true);
      });
    },
  );

  describe('verifiedGuard (регистрация): details требует токен', () => {
    it('нет ни адреса, ни токена -> /auth/register/email', () => {
      expectRedirect(runFlow(verifiedGuard, 'register'), '/auth/register/email');
    });

    it('есть адрес, но не подтверждён -> /auth/register/verify', () => {
      flows.register.email.set('x@y.co');
      expectRedirect(runFlow(verifiedGuard, 'register'), '/auth/register/verify');
    });

    it('токен без адреса -> /auth/register/email', () => {
      flows.register.token.set('vt');
      expectRedirect(runFlow(verifiedGuard, 'register'), '/auth/register/email');
    });

    it('адрес + токен пропускает', () => {
      flows.register.email.set('x@y.co');
      flows.register.token.set('vt');
      expect(runFlow(verifiedGuard, 'register')).toBe(true);
    });
  });

  describe('verifiedGuard (сброс): новый пароль требует resetToken', () => {
    it('нет токена -> /auth/reset/email, даже если адрес есть', () => {
      expectRedirect(runFlow(verifiedGuard, 'reset'), '/auth/reset/email');
      flows.reset.email.set('x@y.co');
      expectRedirect(runFlow(verifiedGuard, 'reset'), '/auth/reset/email');
    });

    it('адрес + токен пропускает', () => {
      flows.reset.email.set('x@y.co');
      flows.reset.token.set('rt');
      expect(runFlow(verifiedGuard, 'reset')).toBe(true);
    });
  });

  describe('состояния флоу не пересекаются', () => {
    it('подтверждённая регистрация не открывает новый пароль сброса', () => {
      flows.register.email.set('x@y.co');
      flows.register.token.set('vt');
      expectRedirect(runFlow(verifiedGuard, 'reset'), '/auth/reset/email');
      expectRedirect(runFlow(pendingEmailGuard, 'reset'), '/auth/reset/email');
    });

    it('подтверждённый сброс не открывает details регистрации', () => {
      flows.reset.email.set('x@y.co');
      flows.reset.token.set('rt');
      expectRedirect(runFlow(verifiedGuard, 'register'), '/auth/register/email');
      expectRedirect(runFlow(pendingEmailGuard, 'register'), '/auth/register/email');
    });
  });

  it('маршрут без data.flow — ошибка конфигурации, а не молчаливая регистрация', () => {
    expect(() => run(pendingEmailGuard)).toThrow('data.flow');
  });
});
