import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AuthService } from '../../../services/auth';
import { AuthFlowService } from '../../../services/auth-flow';
import { typeInto, visibleText } from '../../../testing/dom';
import { stubWebStorage } from '../../../testing/memory-storage';
import { Login } from './login';

const LOGIN = '/api/auth/login';
const USER = { id: 'u1', email: 'a@b.co', firstName: 'Ann', lastName: 'Lee' };

describe('Login', () => {
  let fixture: ComponentFixture<Login>;
  let component: Login;
  let auth: AuthService;
  let httpMock: HttpTestingController;
  let navigate: ReturnType<typeof vi.fn>;
  let navigateByUrl: ReturnType<typeof vi.fn>;
  let snackOpen: ReturnType<typeof vi.fn>;

  const button = () =>
    fixture.nativeElement.querySelector('button[mat-flat-button]') as HTMLButtonElement;
  const form = () => fixture.nativeElement.querySelector('form') as HTMLFormElement;
  const alertText = () =>
    (fixture.nativeElement.querySelector('[role="alert"]') as HTMLElement).textContent!.trim();

  function create(email: string, password: string): void {
    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;
    component.form.patchValue({ email, password });
    fixture.detectChanges();
  }

  beforeEach(() => {
    stubWebStorage();
    snackOpen = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: MatSnackBar, useValue: { open: snackOpen } },
      ],
    });
    const router = TestBed.inject(Router);
    navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true) as never;
    navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true) as never;
    auth = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    vi.unstubAllGlobals();
  });

  it.each([
    ['пустой email', '', 'pw'],
    ['невалидный email', 'not-an-email', 'pw'],
    ['пустой пароль', 'a@b.co', ''],
  ])('%s: кнопка заблокирована, запрос не уходит', (_n, email, password) => {
    create(email, password);
    expect(component.form.invalid).toBe(true);
    // disabledInteractive: кнопка не `disabled` (иначе фокус теряется), а aria-disabled.
    expect(button().getAttribute('aria-disabled')).toBe('true');
    component.onLogin();
    httpMock.expectNone(LOGIN);
  });

  it('submit формы (Enter) вызывает вход; на невалидной форме запрос не уходит', () => {
    create('', '');
    form().dispatchEvent(new Event('submit'));
    httpMock.expectNone(LOGIN);

    component.form.patchValue({ email: 'a@b.co', password: 'pw' });
    form().dispatchEvent(new Event('submit'));
    httpMock.expectOne(LOGIN).flush({ token: 't', user: USER });
  });

  it('пустая форма: Enter помечает поля, показывает ошибки и фокусирует первое невалидное', () => {
    create('', '');
    form().dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    const email = fixture.nativeElement.querySelector('input[name="email"]') as HTMLInputElement;
    // У пустого required-поля Material не ставит aria-invalid (требование выражено через required).
    expect(fixture.nativeElement.textContent).toContain('Email is required');
    expect(fixture.nativeElement.textContent).toContain('Password is required');
    expect(document.activeElement).toBe(email);
  });

  it('formError сбрасывается при правке полей', () => {
    create('a@b.co', 'bad');
    component.onLogin();
    httpMock
      .expectOne(LOGIN)
      .flush({ error: 'Invalid credentials' }, { status: 401, statusText: 'x' });
    expect(component.formError()).toBe('Invalid credentials');
    component.form.patchValue({ password: 'other' });
    expect(component.formError()).toBe('');
  });

  it('двойная отправка во время запроса даёт один запрос', () => {
    create('a@b.co', 'pw');
    form().dispatchEvent(new Event('submit'));
    form().dispatchEvent(new Event('submit'));
    httpMock.expectOne(LOGIN).flush({ token: 't', user: USER });
  });

  it('во время запроса кнопка не disabled (фокус не теряется), но aria-disabled=true', () => {
    create('a@b.co', 'pw');
    button().focus();
    component.onLogin();
    fixture.detectChanges();
    expect(button().disabled).toBe(false);
    expect(button().getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(button());
    httpMock.expectOne(LOGIN).flush({ token: 't', user: USER });
  });

  it('email на логине: autocomplete=username для менеджера паролей', () => {
    create('', '');
    expect(
      fixture.nativeElement.querySelector('input[name="email"]').getAttribute('autocomplete'),
    ).toBe('username');
  });

  it('у страницы есть h1 и поля с name', () => {
    create('', '');
    expect(fixture.nativeElement.querySelector('app-auth-card h1').textContent).toContain(
      'Log in to Gravis',
    );
    expect(fixture.nativeElement.querySelector('input[name="email"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('input[name="password"]')).toBeTruthy();
  });

  it('успех: сессия сохранена, переход на /category', () => {
    create('a@b.co', 'pw');
    component.onLogin();
    const req = httpMock.expectOne(LOGIN);
    expect(req.request.body).toEqual({ email: 'a@b.co', password: 'pw' });
    req.flush({ token: 'access', user: USER });

    expect(auth.token()).toBe('access');
    expect(navigate).toHaveBeenCalledWith(['/category']);
    expect(component.formError()).toBe('');
    expect(component.isSubmitting()).toBe(false);
  });

  it('401: inline-ошибка (role=alert) с текстом API «Invalid credentials», без перехода', () => {
    create('a@b.co', 'bad');
    component.onLogin();
    httpMock
      .expectOne(LOGIN)
      .flush({ error: 'Invalid credentials' }, { status: 401, statusText: 'Unauthorized' });

    fixture.detectChanges();
    expect(alertText()).toBe('Invalid credentials');
    expect(navigate).not.toHaveBeenCalled();
    expect(auth.token()).toBeNull();
    expect(component.isSubmitting()).toBe(false);
  });

  it('ответ без тела (сеть): запасной текст «Invalid email or password»', () => {
    create('a@b.co', 'pw');
    component.onLogin();
    httpMock.expectOne(LOGIN).error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(alertText()).toBe('Invalid email or password');
  });

  it('новая отправка сбрасывает прошлую ошибку', () => {
    create('a@b.co', 'bad');
    component.onLogin();
    httpMock
      .expectOne(LOGIN)
      .flush({ error: 'Invalid credentials' }, { status: 401, statusText: 'x' });
    component.onLogin();
    expect(component.formError()).toBe('');
    httpMock.expectOne(LOGIN).flush({ token: 't', user: USER });
  });

  describe('сообщения о блокировке и лимитах', () => {
    function failWith(status: number, body: object, headers: Record<string, string> = {}): void {
      create('a@b.co', 'pw');
      button().click();
      httpMock.expectOne(LOGIN).flush(body, { status, statusText: 'x', headers });
      fixture.detectChanges();
    }

    it('LOGIN_LOCKED: минуты вверх из Retry-After, кнопка Log in не блокируется', () => {
      failWith(429, { error: 'x', code: 'LOGIN_LOCKED' }, { 'Retry-After': '61' });
      expect(alertText()).toBe(
        'Too many failed attempts. Try again in 2 min or reset your password.',
      );
      expect(button().getAttribute('aria-disabled')).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('LOGIN_LOCKED с Retry-After 5 с -> 1 мин (минимум)', () => {
      failWith(429, { error: 'x', code: 'LOGIN_LOCKED' }, { 'Retry-After': '5' });
      expect(alertText()).toContain('Try again in 1 min');
    });

    it('LOGIN_LOCKED без Retry-After: «later», без NaN', () => {
      failWith(429, { error: 'x', code: 'LOGIN_LOCKED' });
      expect(alertText()).toBe('Too many failed attempts. Try again later or reset your password.');
    });

    it('PASSWORD_DISABLED: текст про сброс пароля; ссылка «Forgot password?» остаётся', () => {
      failWith(403, { error: 'x', code: 'PASSWORD_DISABLED' });
      expect(alertText()).toBe(
        'Sign-in is disabled after too many failed attempts. Reset your password to continue.',
      );
      expect(fixture.nativeElement.querySelector('a[href="/auth/reset/email"]')).toBeTruthy();
    });

    it('RATE_LIMITED', () => {
      failWith(429, { error: 'x', code: 'RATE_LIMITED' }, { 'Retry-After': '900' });
      expect(alertText()).toBe('Too many requests. Try again in 15 min.');
    });

    it('сообщение сбрасывается правкой поля', () => {
      failWith(429, { error: 'x', code: 'LOGIN_LOCKED' }, { 'Retry-After': '60' });
      typeInto(fixture.nativeElement.querySelector('input[name="password"]'), 'other');
      fixture.detectChanges();
      expect(alertText()).toBe('');
    });
  });

  describe('показ пароля', () => {
    const pw = () =>
      fixture.nativeElement.querySelector('input[name="password"]') as HTMLInputElement;
    const toggle = () =>
      fixture.nativeElement.querySelector('app-password-toggle button') as HTMLButtonElement;

    it('кнопка «Show password»: постоянное имя, aria-pressed, type=button; поле скрыто', () => {
      create('', '');
      expect(toggle().getAttribute('aria-label')).toBe('Show password');
      expect(toggle().getAttribute('aria-pressed')).toBe('false');
      expect(toggle().getAttribute('type')).toBe('button');
      expect(pw().type).toBe('password');
      expect(pw().getAttribute('autocomplete')).toBe('current-password');
    });

    it('клик переключает type, имя не меняется, фокус остаётся на кнопке, форма не отправляется', () => {
      create('a@b.co', 'pw');
      toggle().focus();
      toggle().click();
      fixture.detectChanges();

      expect(pw().type).toBe('text');
      expect(toggle().getAttribute('aria-pressed')).toBe('true');
      expect(toggle().getAttribute('aria-label')).toBe('Show password');
      expect(document.activeElement).toBe(toggle());
      httpMock.expectNone(LOGIN);

      toggle().click();
      fixture.detectChanges();
      expect(pw().type).toBe('password');
    });

    it('вставка в поле пароля не блокируется', () => {
      create('', '');
      const paste = new Event('paste', { bubbles: true, cancelable: true });
      pw().dispatchEvent(paste);
      expect(paste.defaultPrevented).toBe(false);
    });

    it('после ошибки входа состояние показа сохраняется', () => {
      create('a@b.co', 'pw');
      toggle().click();
      button().click();
      httpMock
        .expectOne(LOGIN)
        .flush({ error: 'Invalid credentials' }, { status: 401, statusText: 'x' });
      fixture.detectChanges();
      expect(pw().type).toBe('text');
    });
  });

  describe('«Forgot password?»', () => {
    const link = () =>
      fixture.nativeElement.querySelector('a[href="/auth/reset/email"]') as HTMLAnchorElement;

    it('ссылка на /auth/reset/email под полем пароля, справа; email в URL нет', () => {
      create('a@b.co', 'pw');
      expect(visibleText(link())).toBe('Forgot password?');
      expect(link().getAttribute('href')).toBe('/auth/reset/email');
      expect(link().parentElement?.className).toContain('justify-end');
    });

    it('клик передаёт введённый email шагу сброса через сервис, не через URL', () => {
      create('typed@b.co', '');
      link().click();
      expect(TestBed.inject(AuthFlowService).reset.draft()).toBe('typed@b.co');
      expect(link().getAttribute('href')).not.toContain('typed');
      expect(navigateByUrl.mock.calls.map((c) => String(c[0]))).not.toContainEqual(
        expect.stringContaining('typed'),
      );
    });

    it('порядок в DOM и Tab: Create one, Email, Password, Show password, Forgot password?, Log in', () => {
      create('', '');
      const focusable = [
        ...fixture.nativeElement.querySelectorAll('input, button, a[href]'),
      ] as HTMLElement[];
      const labels = focusable.map(
        (el) => el.getAttribute('name') ?? el.getAttribute('aria-label') ?? visibleText(el),
      );
      expect(labels).toEqual([
        'Create one',
        'email',
        'password',
        'Show password',
        'Forgot password?',
        'Log in',
      ]);
    });

    it('«Back» и номера шага на логине нет; Log in на всю ширину', () => {
      create('', '');
      expect(visibleText(fixture.nativeElement)).not.toContain('Back');
      expect(fixture.nativeElement.querySelector('.step')).toBeNull();
      expect(fixture.nativeElement.querySelector('h1').getAttribute('aria-describedby')).toBeNull();
      expect(button().classList.contains('w-full')).toBe(true);
    });

    it('«Create one» — ссылка на регистрацию в подзаголовке', () => {
      create('', '');
      const link = fixture.nativeElement.querySelector(
        'a[href="/auth/register/email"]',
      ) as HTMLAnchorElement;
      expect(visibleText(link)).toBe('Create one');
      expect(fixture.nativeElement.querySelector('.subtitle').contains(link)).toBe(true);
      expect(visibleText(fixture.nativeElement.querySelector('.subtitle'))).toBe(
        "Don't have an account yet? Create one",
      );
    });
  });

  describe('подстановка email', () => {
    it('адрес, возвращённый «Back» или сбросом пароля, подставлен в поле и забран один раз', () => {
      TestBed.inject(AuthFlowService).setLoginEmail('back@b.co');
      fixture = TestBed.createComponent(Login);
      fixture.detectChanges();

      const email = fixture.nativeElement.querySelector('input[name="email"]') as HTMLInputElement;
      expect(email.value).toBe('back@b.co');
      expect(TestBed.inject(AuthFlowService).takeLoginEmail()).toBe('');
    });
  });

  describe('сообщение об истёкшей сессии', () => {
    it('флаг от interceptor: snackbar-ошибка один раз, флаг снят', () => {
      auth.sessionExpired.set(true);
      create('', '');
      expect(snackOpen).toHaveBeenCalledWith(
        'Your session has expired. Please sign in again.',
        'Close',
        { politeness: 'assertive' },
      );
      expect(auth.sessionExpired()).toBe(false);

      fixture.destroy();
      create('', '');
      expect(snackOpen).toHaveBeenCalledTimes(1);
    });

    it('без флага (обычный заход, старт без cookie) сообщения нет', () => {
      create('', '');
      expect(snackOpen).not.toHaveBeenCalled();
    });
  });
});
