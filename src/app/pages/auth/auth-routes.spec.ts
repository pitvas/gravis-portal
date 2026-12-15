import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { AuthFlowService } from '../../services/auth-flow';
import { stubWebStorage } from '../../testing/memory-storage';

// Настоящие маршруты, guard-ы и ленивые компоненты: проверяем, что шаги флоу открываются
// только своим состоянием и тексты берутся из data.flow.
describe('маршруты регистрации и сброса пароля', () => {
  let harness: RouterTestingHarness;
  let flows: AuthFlowService;
  let router: Router;

  async function go(url: string): Promise<string> {
    await harness.navigateByUrl(url);
    return router.url;
  }
  const h1 = () => harness.routeNativeElement?.querySelector('h1')?.textContent?.trim();

  beforeEach(async () => {
    stubWebStorage();
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(withXhr()), provideHttpClientTesting()],
    });
    harness = await RouterTestingHarness.create();
    flows = TestBed.inject(AuthFlowService);
    router = TestBed.inject(Router);
  });

  afterEach(() => vi.unstubAllGlobals());

  describe('/auth/reset/*', () => {
    it('/auth/reset -> /auth/reset/email с текстами сброса', async () => {
      expect(await go('/auth/reset')).toBe('/auth/reset/email');
      expect(h1()).toBe('Reset your password');
      expect(document.title).toBe('Reset password – Gravis');
    });

    it('verify без адреса в памяти (после перезагрузки) -> /auth/reset/email', async () => {
      expect(await go('/auth/reset/verify')).toBe('/auth/reset/email');
    });

    it('password без resetToken -> /auth/reset/email, даже если адрес есть', async () => {
      flows.reset.email.set('x@y.co');
      expect(await go('/auth/reset/password')).toBe('/auth/reset/email');
    });

    it('с адресом verify открывается, тексты сброса, title «Check your email – Gravis»', async () => {
      flows.reset.email.set('x@y.co');
      expect(await go('/auth/reset/verify')).toBe('/auth/reset/verify');
      expect(h1()).toBe('Check your email');
      expect(document.title).toBe('Check your email – Gravis');
    });

    it('с адресом и токеном открывается шаг нового пароля', async () => {
      flows.reset.email.set('x@y.co');
      flows.reset.token.set('rt');
      expect(await go('/auth/reset/password')).toBe('/auth/reset/password');
      expect(h1()).toBe('Choose a new password');
      expect(document.title).toBe('New password – Gravis');
    });
  });

  describe('состояния флоу не пересекаются', () => {
    it('подтверждённый email регистрации не открывает шаги сброса', async () => {
      flows.register.email.set('x@y.co');
      flows.register.token.set('vt');
      expect(await go('/auth/reset/password')).toBe('/auth/reset/email');
      expect(await go('/auth/reset/verify')).toBe('/auth/reset/email');
    });

    it('подтверждённый сброс не открывает шаги регистрации', async () => {
      flows.reset.email.set('x@y.co');
      flows.reset.token.set('rt');
      expect(await go('/auth/register/details')).toBe('/auth/register/email');
      expect(await go('/auth/register/verify')).toBe('/auth/register/email');
    });
  });

  describe('/auth/register/*', () => {
    it('те же компоненты с текстами регистрации', async () => {
      expect(await go('/auth/register/email')).toBe('/auth/register/email');
      expect(h1()).toBe('Create your account');

      flows.register.email.set('x@y.co');
      expect(await go('/auth/register/verify')).toBe('/auth/register/verify');
      expect(h1()).toBe('Verify your email');
    });

    it('details без токена: с адресом -> verify, без адреса -> email', async () => {
      expect(await go('/auth/register/details')).toBe('/auth/register/email');
      flows.register.email.set('x@y.co');
      expect(await go('/auth/register/details')).toBe('/auth/register/verify');
    });

    it('details с токеном открывается', async () => {
      flows.register.email.set('x@y.co');
      flows.register.token.set('vt');
      expect(await go('/auth/register/details')).toBe('/auth/register/details');
      expect(h1()).toBe('Complete your profile');
    });
  });

  it('адреса и токены не попадают в URL при навигации по флоу', async () => {
    flows.reset.email.set('secret@y.co');
    flows.reset.token.set('SECRET-RT');
    for (const url of ['/auth/reset/verify', '/auth/reset/password']) {
      expect(await go(url)).not.toMatch(/secret|SECRET|@/);
    }
  });
});
