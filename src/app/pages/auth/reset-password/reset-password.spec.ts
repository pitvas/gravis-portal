import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AuthFlowService } from '../../../services/auth-flow';
import { buttonByText, typeInto, visibleText } from '../../../testing/dom';
import { MemoryStorage, stubWebStorage } from '../../../testing/memory-storage';
import { ResetPassword } from './reset-password';

const RESET = '/api/auth/password-reset';
const LOGIN_REQUEST = '/api/auth/login';
const GOOD = 'blue river phrase';

describe('ResetPassword', () => {
  let fixture: ComponentFixture<ResetPassword>;
  let flows: AuthFlowService;
  let httpMock: HttpTestingController;
  let navigate: ReturnType<typeof vi.fn>;
  let snackOpen: ReturnType<typeof vi.fn>;

  const root = (): HTMLElement => fixture.nativeElement;
  const field = (name: string) => root().querySelector(`input[name="${name}"]`) as HTMLInputElement;
  const submitButton = () => root().querySelector('button[mat-flat-button]') as HTMLButtonElement;
  const back = () => buttonByText(root(), 'Back');
  const form = () => root().querySelector('form') as HTMLFormElement;
  const alertText = () => visibleText(root().querySelector('[role="alert"]'));

  function fill(password = GOOD, confirm = password): void {
    typeInto(field('password'), password);
    typeInto(field('confirmPassword'), confirm);
    fixture.detectChanges();
  }

  const submit = () => form().dispatchEvent(new Event('submit'));

  beforeEach(() => {
    stubWebStorage();
    navigate = vi.fn().mockResolvedValue(true);
    snackOpen = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate } },
        { provide: MatSnackBar, useValue: { open: snackOpen } },
      ],
    });
    flows = TestBed.inject(AuthFlowService);
    flows.reset.email.set('x@y.co');
    flows.reset.token.set('RT');
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ResetPassword);
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
    vi.unstubAllGlobals();
  });

  describe('вид шага', () => {
    it('заголовок, подзаголовок с адресом, подпись основной кнопки', () => {
      expect(visibleText(root().querySelector('app-auth-card h1'))).toBe('Choose a new password');
      expect(visibleText(root().querySelector('app-auth-card .subtitle'))).toBe(
        'Set a new password for x@y.co',
      );
      expect(root().querySelector('app-auth-card .subtitle span span')?.className).toContain(
        '[overflow-wrap:anywhere]',
      );
      expect(visibleText(submitButton())).toBe('Change password');
    });

    it('поля: подписи, autocomplete, name; у обоих кнопка показа, у нового пароля подсказка', () => {
      expect(visibleText(root().querySelectorAll('mat-label')[0])).toBe('New password');
      expect(visibleText(root().querySelectorAll('mat-label')[1])).toBe('Confirm new password');
      expect(field('password').getAttribute('autocomplete')).toBe('new-password');
      expect(field('confirmPassword').getAttribute('autocomplete')).toBe('new-password');
      expect(
        [...root().querySelectorAll('app-password-toggle button')].map((b) =>
          b.getAttribute('aria-label'),
        ),
      ).toEqual(['Show new password', 'Show new password confirmation']);

      const hints = root().querySelectorAll('mat-hint');
      expect(hints).toHaveLength(1);
      expect(visibleText(hints[0])).toBe(
        'At least 8 characters. A phrase of several words works well.',
      );
      expect((field('password').getAttribute('aria-describedby') ?? '').split(' ')).toContain(
        hints[0].id,
      );
    });

    it('кнопки показа переключают только своё поле и не отправляют форму', () => {
      const [t1, t2] = [
        ...root().querySelectorAll('app-password-toggle button'),
      ] as HTMLButtonElement[];
      expect(field('password').type).toBe('password');
      t1.focus();
      t1.click();
      fixture.detectChanges();
      expect(field('password').type).toBe('text');
      expect(field('confirmPassword').type).toBe('password');
      expect(t1.getAttribute('aria-pressed')).toBe('true');
      expect(document.activeElement).toBe(t1);
      t2.click();
      fixture.detectChanges();
      expect(field('confirmPassword').type).toBe('text');
      httpMock.expectNone(RESET);
    });

    it('нет поля кода и «Resend code»', () => {
      expect(root().querySelector('input[name="code"]')).toBeNull();
      expect(root().textContent).not.toContain('Resend');
    });

    it('«Back» в карточке (type=button), шаг 3 из 3, основная на всю ширину', () => {
      expect(back().getAttribute('type')).toBe('button');
      expect(root().querySelector('app-auth-card .nav')!.contains(back())).toBe(true);
      expect(visibleText(root().querySelector('app-auth-card .step'))).toBe('Step 3 of 3');
      expect(submitButton().classList.contains('w-full')).toBe(true);
    });
  });

  it('скрытое поле username с email флоу для менеджера паролей; в запрос не уходит', () => {
    const u = field('username');
    expect(u.value).toBe('x@y.co');
    expect(u.hidden).toBe(true);
    expect(u.readOnly).toBe(true);
    expect(u.getAttribute('autocomplete')).toBe('username');
    fill();
    submit();
    const req = httpMock.expectOne(RESET);
    expect(req.request.body).toEqual({ email: 'x@y.co', resetToken: 'RT', password: GOOD });
    req.flush({ success: true });
  });

  describe('валидация: «Change password» aria-disabled', () => {
    it('пусто', () => {
      expect(submitButton().getAttribute('aria-disabled')).toBe('true');
    });

    it.each([
      ['короче 8', 'short12', 'short12'],
      ['длиннее 128', 'a'.repeat(129), 'a'.repeat(129)],
      ['несовпадение', GOOD, GOOD + '!'],
      ['пустое подтверждение', GOOD, ''],
    ])('%s', (_name, password, confirm) => {
      fill(password, confirm);
      expect(submitButton().getAttribute('aria-disabled')).toBe('true');
      submit();
      httpMock.expectNone(RESET);
    });

    it('эмодзи считаются как code points: 8 штук хватает', () => {
      fill('👍'.repeat(8));
      expect(submitButton().getAttribute('aria-disabled')).toBeNull();
    });

    it('несовпадение: aria-invalid и «Passwords do not match» на подтверждении', () => {
      fill(GOOD, 'different phrase');
      field('confirmPassword').dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      expect(field('confirmPassword').getAttribute('aria-invalid')).toBe('true');
      expect(root().textContent).toContain('Passwords do not match');
    });

    it('невалидный submit фокусирует первое невалидное поле', () => {
      submit();
      fixture.detectChanges();
      expect(document.activeElement).toBe(field('password'));
      expect(root().textContent).toContain('New password is required');
    });
  });

  describe('успех', () => {
    it('тело {email, resetToken, password}; флоу очищен; логин с подставленным email; snackbar; без запроса login', () => {
      fill();
      submit();
      const req = httpMock.expectOne(RESET);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ email: 'x@y.co', resetToken: 'RT', password: GOOD });
      req.flush({ success: true });

      expect(navigate).toHaveBeenCalledWith(['/auth/login']);
      expect(snackOpen).toHaveBeenCalledWith(
        'Password changed. Sign in with your new password',
        'Close',
        { duration: 5000 },
      );
      expect(flows.reset.token()).toBeNull();
      expect(flows.reset.email()).toBe('');
      expect(flows.takeLoginEmail()).toBe('x@y.co');
      httpMock.expectNone(LOGIN_REQUEST);
    });

    it('пароль и токен не попадают в хранилища и URL перехода', () => {
      fill();
      submit();
      httpMock.expectOne(RESET).flush({ success: true });
      const dump =
        JSON.stringify((localStorage as MemoryStorage).dump()) +
        JSON.stringify((sessionStorage as MemoryStorage).dump());
      expect(dump).not.toContain(GOOD);
      expect(dump).not.toContain('RT');
      expect(JSON.stringify(navigate.mock.calls)).not.toContain('x@y.co');
    });
  });

  describe('отправка', () => {
    it('двойная отправка — один запрос; кнопки aria-disabled, фокус остаётся на «Change password»', () => {
      fill();
      submitButton().focus();
      submit();
      submit();
      fixture.detectChanges();

      expect(submitButton().disabled).toBe(false);
      expect(submitButton().getAttribute('aria-disabled')).toBe('true');
      expect(back().getAttribute('aria-disabled')).toBe('true');
      expect(document.activeElement).toBe(submitButton());
      back().click();
      expect(navigate).not.toHaveBeenCalled();
      httpMock.expectOne(RESET).flush({ success: true });
    });
  });

  describe('ошибки', () => {
    function fail(status: number, body: object | null, headers: Record<string, string> = {}): void {
      fill();
      submitButton().focus();
      submit();
      httpMock.expectOne(RESET).flush(body, { status, statusText: 'x', headers });
      fixture.detectChanges();
    }

    it.each([
      ['PASSWORD_TOO_COMMON', 'This password is too common. Choose another one'],
      [
        'PASSWORD_PERSONAL',
        'Password is based on your name, email or "Gravis". Choose another one',
      ],
    ])(
      '%s: mat-error на «New password», фокус в поле, токен не потрачен, можно отправить снова',
      (code, text) => {
        fail(400, { error: 'x', code });

        expect(visibleText(root().querySelector('mat-error'))).toBe(text);
        expect(field('password').getAttribute('aria-invalid')).toBe('true');
        expect(document.activeElement).toBe(field('password'));
        expect(alertText()).toBe('');
        expect(navigate).not.toHaveBeenCalled();
        expect(flows.reset.token()).toBe('RT');
        expect(submitButton().getAttribute('aria-disabled')).toBe('true');

        fill('another good phrase');
        expect(root().querySelector('mat-error')).toBeNull();
        submit();
        const req = httpMock.expectOne(RESET);
        expect(req.request.body.resetToken).toBe('RT');
        req.flush({ success: true });
      },
    );

    it('RESET_TOKEN_INVALID: snackbar без автозакрытия, токен сброшен, переход на шаг email', () => {
      fail(400, { error: 'x', code: 'RESET_TOKEN_INVALID' });

      expect(snackOpen).toHaveBeenCalledWith('Reset expired, please request a new code', 'Close', {
        politeness: 'assertive',
      });
      expect(flows.reset.token()).toBeNull();
      expect(navigate).toHaveBeenCalledWith(['/auth/reset/email']);
      expect(alertText()).toBe('');
    });

    it('RATE_LIMITED: область role=alert, фокус остаётся на кнопке', () => {
      fail(429, { error: 'x', code: 'RATE_LIMITED' }, { 'Retry-After': '700' });
      expect(alertText()).toBe('Too many requests. Try again in 12 min.');
      expect(root().querySelector('[role="alert"]')).not.toBeNull();
      expect(document.activeElement).toBe(submitButton());
      expect(navigate).not.toHaveBeenCalled();
    });

    it.each([
      ['500', 500],
      ['сеть', 0],
    ])('%s: «Failed to change password», фокус на кнопке, токен цел', (_n, status) => {
      fill();
      submitButton().focus();
      submit();
      const req = httpMock.expectOne(RESET);
      if (status === 0) req.error(new ProgressEvent('error'));
      else req.flush(null, { status, statusText: 'Err' });
      fixture.detectChanges();

      expect(alertText()).toBe('Failed to change password');
      expect(document.activeElement).toBe(submitButton());
      expect(flows.reset.token()).toBe('RT');
      expect(navigate).not.toHaveBeenCalled();
    });

    it('ошибка области снимается правкой поля', () => {
      fail(500, null);
      typeInto(field('password'), 'edited phrase');
      fixture.detectChanges();
      expect(alertText()).toBe('');
    });
  });

  describe('«Back»', () => {
    it('ведёт на шаг email, resetToken сброшен, адрес подставлен', () => {
      back().click();
      expect(navigate).toHaveBeenCalledWith(['/auth/reset/email']);
      expect(flows.reset.token()).toBeNull();
      expect(flows.reset.draft()).toBe('x@y.co');
      expect(flows.reset.email()).toBe('x@y.co');
    });

    it('токен регистрации не затрагивается', () => {
      flows.register.token.set('VT');
      back().click();
      expect(flows.register.token()).toBe('VT');
    });
  });
});
