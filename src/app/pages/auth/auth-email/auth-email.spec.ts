import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthFlowService, Flow } from '../../../services/auth-flow';
import { buttonByText, typeInto, visibleText } from '../../../testing/dom';
import { stubWebStorage } from '../../../testing/memory-storage';
import { AuthEmail } from './auth-email';

const CASES: Record<
  Flow,
  { send: string; verify: string; h1: string; subtitle: string; failure: string }
> = {
  register: {
    send: '/api/auth/send-code',
    verify: '/auth/register/verify',
    h1: 'Create your account',
    subtitle: "Enter your email and we'll send you a code",
    failure: 'Failed to send verification code',
  },
  reset: {
    send: '/api/auth/password-reset/send-code',
    verify: '/auth/reset/verify',
    h1: 'Reset your password',
    subtitle: 'Enter the email you used to sign up',
    failure: 'Failed to send reset code',
  },
};

// Один компонент на оба флоу: вариант задаёт data маршрута.
describe.each<Flow>(['register', 'reset'])('AuthEmail (flow: %s)', (flow) => {
  const c = CASES[flow];
  let fixture: ComponentFixture<AuthEmail>;
  let flows: AuthFlowService;
  let httpMock: HttpTestingController;
  let navigate: ReturnType<typeof vi.fn>;

  const root = (): HTMLElement => fixture.nativeElement;
  const input = () => root().querySelector('input') as HTMLInputElement;
  const next = () => buttonByText(root(), 'Send code');
  const back = () => buttonByText(root(), 'Back');
  const form = () => root().querySelector('form') as HTMLFormElement;
  const alertText = () => visibleText(root().querySelector('[role="alert"]'));

  function create(): void {
    fixture = TestBed.createComponent(AuthEmail);
    fixture.detectChanges();
  }

  const submit = () => form().dispatchEvent(new Event('submit'));

  beforeEach(() => {
    stubWebStorage();
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate } },
        { provide: ActivatedRoute, useValue: { snapshot: { data: { flow } } } },
      ],
    });
    flows = TestBed.inject(AuthFlowService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    vi.unstubAllGlobals();
  });

  it('тексты шага по флоу: h1 и подзаголовок', () => {
    create();
    expect(visibleText(root().querySelector('app-auth-card h1'))).toBe(c.h1);
    expect(visibleText(root().querySelector('app-auth-card .subtitle'))).toBe(c.subtitle);
  });

  it('поле email: name, spellcheck=false, autocapitalize=none, placeholder', () => {
    create();
    expect(input().getAttribute('name')).toBe('email');
    expect(input().getAttribute('spellcheck')).toBe('false');
    expect(input().getAttribute('autocapitalize')).toBe('none');
    expect(input().getAttribute('placeholder')).toBe('you@example.com');
  });

  describe('валидация', () => {
    it.each(['', 'nope', 'a@b', 'a b@c.co'])(
      '«%s»: «Send code» aria-disabled, запрос не уходит',
      (v) => {
        create();
        typeInto(input(), v);
        fixture.detectChanges();
        expect(next().getAttribute('aria-disabled')).toBe('true');
        next().click();
        httpMock.expectNone(c.send);
      },
    );

    it('валидный email: «Send code» активна', () => {
      create();
      typeInto(input(), 'a@b.co');
      fixture.detectChanges();
      expect(next().getAttribute('aria-disabled')).toBeNull();
    });

    it('пустая форма: Enter показывает ошибку и переносит фокус в поле', () => {
      create();
      submit();
      fixture.detectChanges();
      expect(root().textContent).toContain('Email is required');
      expect(document.activeElement).toBe(input());
    });
  });

  describe('отправка', () => {
    it('POST с { email }; при 200 переход на verify, адрес сохранён во флоу', () => {
      create();
      typeInto(input(), 'a@b.co');
      submit();

      const req = httpMock.expectOne(c.send);
      expect(req.request.body).toEqual({ email: 'a@b.co' });
      req.flush({ success: true });

      expect(navigate).toHaveBeenCalledWith([c.verify]);
      expect(flows.state(flow).email()).toBe('a@b.co');
    });

    it('другой флоу не затронут', () => {
      create();
      typeInto(input(), 'a@b.co');
      submit();
      httpMock.expectOne(c.send).flush({ success: true });
      const other = flows.state(flow === 'register' ? 'reset' : 'register');
      expect(other.email()).toBe('');
      expect(other.cooldownUntil()).toBe(0);
    });

    it('двойная отправка (Enter дважды) — один запрос; во время запроса «Send code» и Back aria-disabled, фокус не теряется', () => {
      create();
      typeInto(input(), 'a@b.co');
      next().focus();
      submit();
      submit();
      fixture.detectChanges();

      expect(next().disabled).toBe(false);
      expect(next().getAttribute('aria-disabled')).toBe('true');
      expect(back().getAttribute('aria-disabled')).toBe('true');
      expect(document.activeElement).toBe(next());
      httpMock.expectOne(c.send).flush({ success: true });
    });

    it('клик по Back во время запроса игнорируется', () => {
      create();
      typeInto(input(), 'a@b.co');
      submit();
      back().click();
      expect(navigate).not.toHaveBeenCalled();
      httpMock.expectOne(c.send).flush({ success: true });
    });

    it.each([
      ['сеть', 0],
      ['500', 500],
    ])('%s: inline role=alert «%s», без перехода, повтор возможен', (_n, status) => {
      create();
      typeInto(input(), 'a@b.co');
      submit();
      const req = httpMock.expectOne(c.send);
      if (status === 0) req.error(new ProgressEvent('error'));
      else req.flush(null, { status, statusText: 'Err' });
      fixture.detectChanges();

      expect(alertText()).toBe(c.failure);
      expect(navigate).not.toHaveBeenCalled();
      expect(next().getAttribute('aria-disabled')).toBeNull();
    });

    it('область role=alert постоянно в DOM и пуста без ошибки, после сброса пуста снова', () => {
      create();
      // :empty — без пробелов вокруг {{ formError() }}; от этого зависит резерв места в вёрстке.
      expect(root().querySelector('p[role="alert"]')!.matches(':empty')).toBe(true);
      typeInto(input(), 'a@b.co');
      submit();
      httpMock.expectOne(c.send).flush(null, { status: 500, statusText: 'x' });
      fixture.detectChanges();
      expect(root().querySelector('p[role="alert"]')!.matches(':empty')).toBe(false);
      typeInto(input(), 'a@b.com');
      fixture.detectChanges();
      expect(root().querySelector('p[role="alert"]')!.matches(':empty')).toBe(true);
    });

    it('ошибка очищается правкой поля и новой отправкой', () => {
      create();
      typeInto(input(), 'a@b.co');
      submit();
      httpMock.expectOne(c.send).flush(null, { status: 500, statusText: 'x' });
      fixture.detectChanges();
      expect(alertText()).toBe(c.failure);

      typeInto(input(), 'c@d.co');
      fixture.detectChanges();
      expect(alertText()).toBe('');
    });

    it('CODE_HOURLY_LIMIT: область ошибки с минутами из Retry-After', () => {
      create();
      typeInto(input(), 'a@b.co');
      submit();
      httpMock
        .expectOne(c.send)
        .flush(
          { error: 'x', code: 'CODE_HOURLY_LIMIT' },
          { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '1800' } },
        );
      fixture.detectChanges();

      expect(alertText()).toBe('Too many codes requested for this email. Try again in 30 min.');
      expect(navigate).not.toHaveBeenCalled();
      expect(alertRole()).toBe('alert');
    });

    it('RATE_LIMITED: «Too many requests…», Retry-After 61 с -> 2 мин', () => {
      create();
      typeInto(input(), 'a@b.co');
      submit();
      httpMock
        .expectOne(c.send)
        .flush(
          { error: 'x', code: 'RATE_LIMITED' },
          { status: 429, statusText: 'x', headers: { 'Retry-After': '61' } },
        );
      fixture.detectChanges();
      expect(alertText()).toBe('Too many requests. Try again in 2 min.');
    });

    it('RATE_LIMITED без Retry-After: «later», а не NaN', () => {
      create();
      typeInto(input(), 'a@b.co');
      submit();
      httpMock
        .expectOne(c.send)
        .flush({ error: 'x', code: 'RATE_LIMITED' }, { status: 429, statusText: 'x' });
      fixture.detectChanges();
      expect(alertText()).toBe('Too many requests. Try again later.');
    });

    function alertRole(): string | null {
      return root().querySelector('p[role="alert"]')?.getAttribute('role') ?? null;
    }
  });

  describe('кулдаун кода', () => {
    it('429 CODE_COOLDOWN: ошибки нет, переход на verify, отсчёт из Retry-After', () => {
      create();
      typeInto(input(), 'a@b.co');
      const before = Date.now();
      submit();
      httpMock
        .expectOne(c.send)
        .flush(
          { error: 'x', code: 'CODE_COOLDOWN' },
          { status: 429, statusText: 'x', headers: { 'Retry-After': '42' } },
        );
      fixture.detectChanges();

      expect(alertText()).toBe('');
      expect(navigate).toHaveBeenCalledWith([c.verify]);
      const until = flows.state(flow).cooldownUntil();
      expect(until).toBeGreaterThanOrEqual(before + 42_000);
      expect(until).toBeLessThan(before + 43_000);
    });

    it('тот же адрес во время кулдауна — без запроса, переход на verify, отсчёт не сброшен', () => {
      flows.state(flow).email.set('a@b.co');
      flows.state(flow).draft.set('a@b.co');
      flows.state(flow).cooldownUntil.set(Date.now() + 30_000);
      const until = flows.state(flow).cooldownUntil();
      create();

      expect(input().value).toBe('a@b.co');
      submit();

      httpMock.expectNone(c.send);
      expect(navigate).toHaveBeenCalledWith([c.verify]);
      expect(flows.state(flow).cooldownUntil()).toBe(until);
    });

    it('другой адрес во время кулдауна — обычный запрос', () => {
      flows.state(flow).email.set('a@b.co');
      flows.state(flow).draft.set('a@b.co');
      flows.state(flow).cooldownUntil.set(Date.now() + 30_000);
      create();

      typeInto(input(), 'z@b.co');
      submit();
      httpMock.expectOne(c.send).flush({ success: true });
      expect(navigate).toHaveBeenCalledWith([c.verify]);
    });
  });

  describe('«Back»', () => {
    it('ведёт на /auth/login и переносит введённый email в форму логина', () => {
      create();
      typeInto(input(), 'typo@exampl.co');
      back().click();

      expect(navigate).toHaveBeenCalledWith(['/auth/login']);
      expect(flows.takeLoginEmail()).toBe('typo@exampl.co');
    });

    it('это кнопка type="button" в карточке, «Send code» на всю ширину; шаг 1 из 3', () => {
      create();
      expect(back().getAttribute('type')).toBe('button');
      expect(root().querySelector('app-auth-card .nav')!.contains(back())).toBe(true);
      expect(next().classList.contains('w-full')).toBe(true);
      expect(visibleText(root().querySelector('app-auth-card .step'))).toBe('Step 1 of 3');
    });

    it('Enter в поле не нажимает «Back»', () => {
      create();
      typeInto(input(), 'a@b.co');
      submit();
      expect(navigate).not.toHaveBeenCalled();
      httpMock.expectOne(c.send).flush({ success: true });
    });
  });

  describe('подстановка адреса', () => {
    it('показывает draft флоу (введённый на логине, «Back» с verify)', () => {
      flows.state(flow).draft.set('from@login.co');
      create();
      expect(input().value).toBe('from@login.co');
      // подставленный адрес не уводит фокус в поле
      expect(document.activeElement).not.toBe(input());
    });

    it('draft другого флоу не подставляется', () => {
      flows.state(flow === 'register' ? 'reset' : 'register').draft.set('other@x.co');
      create();
      expect(input().value).toBe('');
    });
  });

  it('у страницы один h1 в карточке', () => {
    create();
    expect(root().querySelectorAll('h1')).toHaveLength(1);
    expect(root().querySelector('app-auth-card h1')?.getAttribute('tabindex')).toBe('-1');
  });
});
