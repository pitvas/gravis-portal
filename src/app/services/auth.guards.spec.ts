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
import { authGuard, publicGuard, pendingEmailGuard, emailVerifiedGuard } from './auth.guards';

describe('auth guards', () => {
  let auth: AuthService;
  let router: Router;

  beforeEach(() => {
    stubWebStorage();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withXhr()), provideHttpClientTesting()],
    });
    auth = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
  });

  afterEach(() => vi.unstubAllGlobals());

  function run(guard: typeof authGuard) {
    return TestBed.runInInjectionContext(() =>
      guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
  }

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

  describe('pendingEmailGuard (verify требует только pendingEmail)', () => {
    it('без pendingEmail -> /auth/register/email', () => {
      expectRedirect(run(pendingEmailGuard), '/auth/register/email');
    });

    it('с pendingEmail пропускает, emailVerified не нужен', () => {
      auth.pendingEmail.set('x@y.co');
      expect(run(pendingEmailGuard)).toBe(true);
    });
  });

  describe('emailVerifiedGuard', () => {
    it('нет ни pendingEmail, ни emailVerified -> /auth/register/email', () => {
      expectRedirect(run(emailVerifiedGuard), '/auth/register/email');
    });

    it('есть pendingEmail, но не подтверждён -> /auth/register/verify', () => {
      auth.pendingEmail.set('x@y.co');
      expectRedirect(run(emailVerifiedGuard), '/auth/register/verify');
    });

    it('emailVerified без pendingEmail -> /auth/register/email', () => {
      auth.emailVerified.set(true);
      expectRedirect(run(emailVerifiedGuard), '/auth/register/email');
    });

    it('pendingEmail + emailVerified пропускает (токен не обязателен — старый API)', () => {
      auth.pendingEmail.set('x@y.co');
      auth.emailVerified.set(true);
      expect(auth.verificationToken()).toBeNull();
      expect(run(emailVerifiedGuard)).toBe(true);
    });
  });
});
