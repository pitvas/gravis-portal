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

    it('порядок в DOM и Tab: Create one, Email, Password, Show password, Forgot password?, Log in, Try the demo', () => {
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
        'Try the demo',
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

  describe('«Try the demo»', () => {
    const DEMO = '/api/auth/demo';
    const DEMO_USER = {
      ...USER,
      firstName: 'Demo',
      lastName: 'User',
      demoExpiresAt: '2026-12-17T10:00:00.000Z',
    };
    const NOTE = 'No sign-up needed. The demo is deleted after 24 hours.';

    const demoButton = () =>
      fixture.nativeElement.querySelector('button[mat-stroked-button]') as HTMLButtonElement;
    const alerts = () =>
      [...fixture.nativeElement.querySelectorAll('[role="alert"]')] as HTMLElement[];
    const demoAlert = () => alerts()[1];
    const status = () => fixture.nativeElement.querySelector('[role="status"]') as HTMLElement;
    const note = () => fixture.nativeElement.querySelector('#demo-note') as HTMLElement | null;
    const spinner = () => demoButton().querySelector('mat-spinner, mat-progress-spinner');
    const clickDemo = () => {
      demoButton().click();
      fixture.detectChanges();
    };
    const fail = (status: number, body: object = {}) =>
      httpMock.expectOne(DEMO).flush(body, { status, statusText: 'x' });

    afterEach(() => vi.useRealTimers());

    it('кнопка вне <form>, type=button, после «Log in»; между ними текст «or»', () => {
      create('', '');
      expect(demoButton().textContent).toContain('Try the demo');
      expect(demoButton().type).toBe('button');
      expect(form().contains(demoButton())).toBe(false);
      expect(
        button().compareDocumentPosition(demoButton()) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      const or = [...fixture.nativeElement.querySelectorAll('span')].find(
        (el) => (el as HTMLElement).textContent!.trim() === 'or',
      ) as HTMLElement;
      expect(or).toBeTruthy();
      expect(or.getAttribute('aria-hidden')).toBeNull();
      expect(button().compareDocumentPosition(or) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(
        or.compareDocumentPosition(demoButton()) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('в Tab-порядке «Try the demo» сразу после «Log in»', () => {
      create('', '');
      const tabbable = [
        ...fixture.nativeElement.querySelectorAll('a[href], button, input'),
      ] as HTMLElement[];
      const names = tabbable.map((el) => el.textContent!.trim() || el.getAttribute('name'));
      const logIn = names.indexOf('Log in');
      expect(names[logIn + 1]).toBe('Try the demo');
    });

    it('подпись связана с кнопкой через aria-describedby', () => {
      create('', '');
      expect(demoButton().getAttribute('aria-describedby')).toBe('demo-note');
      expect(visibleText(note())).toBe(NOTE);
    });

    describe('прокрутка к ошибке', () => {
      // В jsdom scrollIntoView нет: подставляем на время теста.
      let scroll: ReturnType<typeof vi.fn>;
      beforeEach(() => {
        scroll = vi.fn();
        Element.prototype.scrollIntoView = scroll as never;
      });
      afterEach(() => {
        delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
      });

      it('ошибка демо: слот прокручен в видимую область (nearest, без плавности), фокус на кнопке', () => {
        create('', '');
        demoButton().focus();
        clickDemo();
        expect(scroll).not.toHaveBeenCalled();
        fail(503, { code: 'DEMO_UNAVAILABLE' });
        fixture.detectChanges();
        expect(scroll).toHaveBeenCalledTimes(1);
        expect(scroll).toHaveBeenCalledWith({ block: 'nearest', behavior: 'instant' });
        expect(scroll.mock.contexts[0]).toBe(demoAlert().parentElement);
        expect(document.activeElement).toBe(demoButton());
      });

      it('успех: прокрутки нет', () => {
        create('', '');
        clickDemo();
        httpMock.expectOne(DEMO).flush({ token: 't', user: DEMO_USER });
        fixture.detectChanges();
        expect(scroll).not.toHaveBeenCalled();
      });
    });

    it('клик: один POST /api/auth/demo, успех кладёт сессию и открывает /category', () => {
      create('', '');
      clickDemo();
      const req = httpMock.expectOne(DEMO);
      expect(req.request.method).toBe('POST');
      req.flush({ token: 'demo-tok', user: DEMO_USER });
      expect(auth.token()).toBe('demo-tok');
      expect(auth.isDemo()).toBe(true);
      expect(navigate).toHaveBeenCalledWith(['/category']);
    });

    it('пока запрос в пути, повторные клики второго запроса не дают', () => {
      create('', '');
      clickDemo();
      clickDemo();
      clickDemo();
      httpMock.expectOne(DEMO).flush({ token: 't', user: DEMO_USER });
    });

    it('пустая форма: клик не показывает ошибки полей и не шлёт вход', () => {
      create('', '');
      clickDemo();
      expect(fixture.nativeElement.textContent).not.toContain('Email is required');
      expect(fixture.nativeElement.textContent).not.toContain('Password is required');
      httpMock.expectNone(LOGIN);
      httpMock.expectOne(DEMO).flush({ token: 't', user: DEMO_USER });
    });

    it('пока создаётся демо: обе кнопки aria-disabled, фокус на «Try the demo», Enter вход не шлёт', () => {
      create('a@b.co', 'pw');
      demoButton().focus();
      clickDemo();
      expect(demoButton().getAttribute('aria-disabled')).toBe('true');
      expect(button().getAttribute('aria-disabled')).toBe('true');
      expect(demoButton().disabled).toBe(false);
      expect(document.activeElement).toBe(demoButton());
      form().dispatchEvent(new Event('submit'));
      httpMock.expectNone(LOGIN);
      httpMock.expectOne(DEMO).flush({ token: 't', user: DEMO_USER });
    });

    it('статус «Creating your demo…» заполнен на время запроса и пуст после', () => {
      create('', '');
      expect(visibleText(status())).toBe('');
      expect(status().classList).toContain('sr-only');
      clickDemo();
      expect(visibleText(status())).toBe('Creating your demo…');
      fail(503, { code: 'DEMO_UNAVAILABLE' });
      fixture.detectChanges();
      expect(visibleText(status())).toBe('');
    });

    it('пока идёт вход: «Try the demo» aria-disabled, без спиннера и без запроса демо', () => {
      create('a@b.co', 'pw');
      component.onLogin();
      fixture.detectChanges();
      expect(demoButton().getAttribute('aria-disabled')).toBe('true');
      expect(spinner()).toBeNull();
      demoButton().click();
      httpMock.expectNone(DEMO);
      httpMock.expectOne(LOGIN).flush({ token: 't', user: USER });
    });

    it('спиннер появляется через 200 мс, не раньше', () => {
      vi.useFakeTimers({
        toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
      });
      create('', '');
      clickDemo();
      vi.advanceTimersByTime(199);
      fixture.detectChanges();
      expect(spinner()).toBeNull();
      vi.advanceTimersByTime(1);
      fixture.detectChanges();
      expect(spinner()).not.toBeNull();
      expect(spinner()!.getAttribute('aria-hidden')).toBe('true');
      fail(503, { code: 'DEMO_UNAVAILABLE' });
      fixture.detectChanges();
      expect(spinner()).toBeNull();
    });

    it('быстрый ответ: спиннер не мигает', () => {
      vi.useFakeTimers({
        toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
      });
      create('', '');
      clickDemo();
      vi.advanceTimersByTime(100);
      httpMock.expectOne(DEMO).flush({ token: 't', user: DEMO_USER });
      vi.advanceTimersByTime(500);
      fixture.detectChanges();
      expect(spinner()).toBeNull();
    });

    describe('ошибки', () => {
      it.each([
        [
          429,
          { code: 'DEMO_BUSY' },
          'Too many demos right now. Try again later or create an account.',
        ],
        [
          503,
          { code: 'DEMO_UNAVAILABLE' },
          'The demo is unavailable right now. Try again later or create an account.',
        ],
        [500, {}, 'The demo is unavailable right now. Try again later or create an account.'],
        [
          403,
          { error: 'Forbidden' },
          'The demo is unavailable right now. Try again later or create an account.',
        ],
      ])('%s: свой текст в отдельной области role=alert вместо подписи', (code, body, text) => {
        create('', '');
        clickDemo();
        fail(code, body);
        fixture.detectChanges();
        expect(visibleText(demoAlert())).toBe(text);
        // не область входа: та пуста, а ошибка демо стоит ниже формы
        expect(visibleText(alerts()[0])).toBe('');
        expect(form().contains(demoAlert())).toBe(false);
        expect(note()).toBeNull();
        expect(demoButton().hasAttribute('aria-describedby')).toBe(false);
        expect(demoButton().getAttribute('aria-disabled')).not.toBe('true');
        expect(navigate).not.toHaveBeenCalled();
      });

      it('сеть: тот же запасной текст', () => {
        create('', '');
        clickDemo();
        httpMock.expectOne(DEMO).error(new ProgressEvent('error'));
        fixture.detectChanges();
        expect(visibleText(demoAlert())).toBe(
          'The demo is unavailable right now. Try again later or create an account.',
        );
      });

      it('после ошибки можно нажать ещё раз: ошибка очищается в момент клика', () => {
        create('', '');
        clickDemo();
        fail(429, { code: 'DEMO_BUSY' });
        fixture.detectChanges();
        expect(visibleText(demoAlert())).not.toBe('');
        clickDemo();
        expect(visibleText(demoAlert())).toBe('');
        expect(note()).not.toBeNull();
        httpMock.expectOne(DEMO).flush({ token: 't', user: DEMO_USER });
        expect(navigate).toHaveBeenCalledWith(['/category']);
      });

      it('ошибка не уходит в formError, а правка полей её не снимает', () => {
        create('', '');
        clickDemo();
        fail(429, { code: 'DEMO_BUSY' });
        fixture.detectChanges();
        expect(component.formError()).toBe('');
        component.form.patchValue({ email: 'x@y.co' });
        fixture.detectChanges();
        expect(visibleText(demoAlert())).not.toBe('');
      });

      it('клик по демо очищает formError, отправка входа очищает ошибку демо', () => {
        create('a@b.co', 'bad');
        component.onLogin();
        httpMock
          .expectOne(LOGIN)
          .flush({ error: 'Invalid credentials' }, { status: 401, statusText: 'x' });
        expect(component.formError()).toBe('Invalid credentials');
        clickDemo();
        expect(component.formError()).toBe('');
        fail(429, { code: 'DEMO_BUSY' });
        fixture.detectChanges();
        expect(visibleText(demoAlert())).not.toBe('');
        component.onLogin();
        fixture.detectChanges();
        expect(visibleText(demoAlert())).toBe('');
        expect(note()).not.toBeNull();
        httpMock.expectOne(LOGIN).flush({ token: 't', user: USER });
      });
    });

    describe('конец демо', () => {
      it('demoEnded: snackbar про демо вместо «session has expired», один раз, флаги сняты', () => {
        auth.sessionExpired.set(true);
        auth.demoEnded.set(true);
        create('', '');
        expect(snackOpen).toHaveBeenCalledTimes(1);
        expect(snackOpen).toHaveBeenCalledWith(
          'Your demo has ended. Start a new one or create an account.',
          'Close',
          { politeness: 'assertive' },
        );
        expect(auth.sessionExpired()).toBe(false);
        expect(auth.demoEnded()).toBe(false);

        fixture.destroy();
        create('', '');
        expect(snackOpen).toHaveBeenCalledTimes(1);
      });
    });
  });
});
