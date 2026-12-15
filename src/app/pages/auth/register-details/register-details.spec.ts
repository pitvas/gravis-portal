import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AuthService } from '../../../services/auth';
import { AuthFlowService } from '../../../services/auth-flow';
import { typeInto, visibleText } from '../../../testing/dom';
import { stubWebStorage } from '../../../testing/memory-storage';
import { RegisterDetails } from './register-details';

const REGISTER = '/api/auth/register';
const USER = { id: 'u1', email: 'x@y.co', firstName: 'Ann', lastName: 'Lee' };
const VALID = {
  firstName: 'Ann',
  lastName: 'Lee',
  password: 'password1',
  confirmPassword: 'password1',
};

// Настоящий AuthService + HttpTestingController (а не фейк): страница реагирует
// на реальные ошибки HTTP, а нам важно, что она сбрасывает именно состояние сервиса.
describe('RegisterDetails', () => {
  let fixture: ComponentFixture<RegisterDetails>;
  let component: RegisterDetails;
  let auth: AuthService;
  let flows: AuthFlowService;
  let httpMock: HttpTestingController;
  let navigate: ReturnType<typeof vi.fn>;
  let open: ReturnType<typeof vi.fn>;

  function create(values: Partial<typeof VALID> = VALID): void {
    fixture = TestBed.createComponent(RegisterDetails);
    component = fixture.componentInstance;
    component.form.patchValue(values);
    fixture.detectChanges();
  }

  beforeEach(() => {
    stubWebStorage();
    navigate = vi.fn().mockResolvedValue(true);
    open = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate } },
        { provide: MatSnackBar, useValue: { open } },
      ],
    });
    auth = TestBed.inject(AuthService);
    flows = TestBed.inject(AuthFlowService);
    flows.register.email.set('x@y.co');
    flows.register.token.set('vt');
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    vi.unstubAllGlobals();
  });

  function finishButton(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('button[mat-flat-button]');
  }
  const form = () => fixture.nativeElement.querySelector('form') as HTMLFormElement;
  const alertText = () =>
    (fixture.nativeElement.querySelector('[role="alert"]') as HTMLElement).textContent!.trim();
  const passwordInput = () =>
    fixture.nativeElement.querySelector('input[name="password"]') as HTMLInputElement;
  const confirmInput = () =>
    fixture.nativeElement.querySelector('input[name="confirmPassword"]') as HTMLInputElement;

  describe('«Create account» disabled, пока форма невалидна', () => {
    it('валидная форма — кнопка активна', () => {
      create();
      expect(component.form.valid).toBe(true);
      expect(finishButton().disabled).toBe(false);
      expect(finishButton().getAttribute('aria-disabled')).toBeNull();
    });

    it.each<[string, Partial<typeof VALID>]>([
      ['пустой firstName', { firstName: '' }],
      ['пустой lastName', { lastName: '' }],
      ['пустой password', { password: '', confirmPassword: '' }],
      ['пустой confirmPassword', { confirmPassword: '' }],
      ['password < 8', { password: 'short12', confirmPassword: 'short12' }],
      ['firstName > 50', { firstName: 'a'.repeat(51) }],
      ['lastName > 50', { lastName: 'a'.repeat(51) }],
      ['пароли не совпадают', { confirmPassword: 'password2' }],
    ])('%s', (_name, override) => {
      create({ ...VALID, ...override });
      expect(component.form.invalid).toBe(true);
      // disabledInteractive: не `disabled`, а aria-disabled (фокус не теряется).
      expect(finishButton().getAttribute('aria-disabled')).toBe('true');

      component.onFinish();
      httpMock.expectNone(REGISTER);
    });

    it('граничные значения валидны: 8 символов пароля, 50 символов имён', () => {
      create({
        firstName: 'a'.repeat(50),
        lastName: 'b'.repeat(50),
        password: '12345678',
        confirmPassword: '12345678',
      });
      expect(component.form.valid).toBe(true);
    });

    it('несовпадение паролей даёт ошибку passwordsMismatch на форме', () => {
      create({ ...VALID, confirmPassword: 'nope' });
      expect(component.form.errors).toEqual({ passwordsMismatch: true });
    });
  });

  describe('несовпадение паролей (B1)', () => {
    it('confirmPassword получает aria-invalid и видимый «Passwords do not match»', () => {
      create({ ...VALID, confirmPassword: 'password2' });
      expect(confirmInput().getAttribute('aria-invalid')).toBe('false');

      component.form.controls.confirmPassword.markAsTouched();
      fixture.detectChanges();

      expect(confirmInput().getAttribute('aria-invalid')).toBe('true');
      expect(fixture.nativeElement.textContent).toContain('Passwords do not match');
      const describedBy = confirmInput().getAttribute('aria-describedby') ?? '';
      const errorEl = fixture.nativeElement.querySelector('mat-error') as HTMLElement;
      expect(describedBy.split(' ')).toContain(errorEl.id);
    });

    it('если пароли совпадают — ошибки нет', () => {
      create();
      component.form.controls.confirmPassword.markAsTouched();
      fixture.detectChanges();
      expect(confirmInput().getAttribute('aria-invalid')).toBe('false');
      expect(fixture.nativeElement.textContent).not.toContain('Passwords do not match');
    });
  });

  describe('submit формы (Enter) и повторные отправки', () => {
    it('невалидная форма: запроса нет, поля помечены touched', () => {
      create({ ...VALID, firstName: '' });
      form().dispatchEvent(new Event('submit'));
      httpMock.expectNone(REGISTER);
      expect(component.form.controls.firstName.touched).toBe(true);
    });

    it('невалидный submit фокусирует первое невалидное поле', () => {
      create({ ...VALID, firstName: '', lastName: '' });
      form().dispatchEvent(new Event('submit'));
      expect(document.activeElement).toBe(
        fixture.nativeElement.querySelector('input[name="firstName"]'),
      );
    });

    it('formError сбрасывается при правке полей', () => {
      create();
      component.onFinish();
      httpMock
        .expectOne(REGISTER)
        .flush({ error: 'Email already registered' }, { status: 409, statusText: 'x' });
      expect(component.formError()).toBe('Email already registered');
      component.form.patchValue({ firstName: 'Bob' });
      expect(component.formError()).toBe('');
    });

    it('двойной submit — один запрос; кнопка не disabled, но aria-disabled', () => {
      create();
      form().dispatchEvent(new Event('submit'));
      form().dispatchEvent(new Event('submit'));
      fixture.detectChanges();
      expect(finishButton().disabled).toBe(false);
      expect(finishButton().getAttribute('aria-disabled')).toBe('true');
      httpMock.expectOne(REGISTER).flush({ token: 'a', user: USER });
    });

    it('у полей есть name, у страницы h1', () => {
      create();
      for (const n of ['firstName', 'lastName', 'password', 'confirmPassword']) {
        expect(fixture.nativeElement.querySelector(`input[name="${n}"]`)).toBeTruthy();
      }
      expect(fixture.nativeElement.querySelector('app-auth-card h1')).toBeTruthy();
    });
  });

  describe('успешная регистрация', () => {
    it('тело без confirmPassword, с токеном; snackbar, переход на /category, сессия сохранена', () => {
      create();
      component.onFinish();
      expect(component.isSubmitting()).toBe(true);

      const req = httpMock.expectOne(REGISTER);
      expect(req.request.body).toEqual({
        email: 'x@y.co',
        firstName: 'Ann',
        lastName: 'Lee',
        password: 'password1',
        verificationToken: 'vt',
      });
      req.flush({ token: 'access', user: USER }, { status: 201, statusText: 'Created' });

      expect(open).toHaveBeenCalledWith('Account created successfully', 'Close', {
        duration: 5000,
      });
      expect(navigate).toHaveBeenCalledWith(['/category']);
      expect(auth.token()).toBe('access');
      expect(JSON.parse(localStorage.getItem('gravis.user')!)).toEqual(USER);
      expect(flows.register.email()).toBe('');
      expect(flows.register.token()).toBeNull();
      expect(component.isSubmitting()).toBe(false);
    });

    it('без токена запрос не уходит (ветки «старый API» больше нет)', () => {
      flows.register.token.set(null);
      create();
      component.onFinish();
      httpMock.expectNone(REGISTER);
    });
  });

  describe('ошибки register', () => {
    it('400 EMAIL_NOT_VERIFIED: токен сброшен, snackbar, переход на шаг email', () => {
      create();
      component.onFinish();
      httpMock
        .expectOne(REGISTER)
        .flush(
          { error: 'Email not verified', code: 'EMAIL_NOT_VERIFIED' },
          { status: 400, statusText: 'Bad Request' },
        );

      expect(flows.register.token()).toBeNull();
      expect(flows.register.email()).toBe('x@y.co');
      expect(open).toHaveBeenCalledWith(
        'Verification expired, please confirm your email again',
        'Close',
        { politeness: 'assertive' },
      );
      expect(navigate).toHaveBeenCalledWith(['/auth/register/email']);
      expect(navigate).not.toHaveBeenCalledWith(['/category']);
      expect(component.isSubmitting()).toBe(false);
    });

    it('400 без известного code (напр. Validation failed): запасной текст, без сброса и перехода', () => {
      create();
      component.onFinish();
      httpMock
        .expectOne(REGISTER)
        .flush({ error: 'Validation failed' }, { status: 400, statusText: 'Bad Request' });

      fixture.detectChanges();
      expect(alertText()).toBe('Failed to create account');
      expect(open).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
      expect(flows.register.token()).toBe('vt');
    });

    it('RATE_LIMITED: «Too many requests…» в области ошибки', () => {
      create();
      component.onFinish();
      httpMock
        .expectOne(REGISTER)
        .flush(
          { error: 'x', code: 'RATE_LIMITED' },
          { status: 429, statusText: 'x', headers: { 'Retry-After': '120' } },
        );
      fixture.detectChanges();
      expect(alertText()).toBe('Too many requests. Try again in 2 min.');
    });

    it('409: сообщение API inline (role=alert), остаёмся на странице, подтверждение сохранено', () => {
      create();
      component.onFinish();
      httpMock
        .expectOne(REGISTER)
        .flush({ error: 'Email already registered' }, { status: 409, statusText: 'Conflict' });

      fixture.detectChanges();
      expect(alertText()).toBe('Email already registered');
      expect(open).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
      expect(flows.register.email()).toBe('x@y.co');
      expect(component.isSubmitting()).toBe(false);
    });

    it('сетевая ошибка без тела: запасной текст «Failed to create account»', () => {
      create();
      component.onFinish();
      httpMock.expectOne(REGISTER).error(new ProgressEvent('error'));

      fixture.detectChanges();
      expect(alertText()).toBe('Failed to create account');
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('длина пароля в code points (как в API)', () => {
    it('8 эмодзи (16 единиц UTF-16) — достаточно; 7 — мало', () => {
      create({ ...VALID, password: '👍'.repeat(8), confirmPassword: '👍'.repeat(8) });
      expect(finishButton().getAttribute('aria-disabled')).toBeNull();
      typeInto(passwordInput(), '👍'.repeat(7));
      typeInto(confirmInput(), '👍'.repeat(7));
      fixture.detectChanges();
      expect(finishButton().getAttribute('aria-disabled')).toBe('true');
    });

    it('128 символов проходят, 129 — «Max 128 characters», «Create account» заблокирована', () => {
      create({ ...VALID, password: '👍'.repeat(128), confirmPassword: '👍'.repeat(128) });
      expect(finishButton().getAttribute('aria-disabled')).toBeNull();

      typeInto(passwordInput(), '👍'.repeat(129));
      typeInto(confirmInput(), '👍'.repeat(129));
      fixture.detectChanges();
      expect(finishButton().getAttribute('aria-disabled')).toBe('true');
      passwordInput().dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Max 128 characters');
    });

    it('короткий пароль: «Password must be at least 8 characters»', () => {
      create({ ...VALID, password: 'short12', confirmPassword: 'short12' });
      passwordInput().dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Password must be at least 8 characters');
    });
  });

  describe('имена из одних пробелов', () => {
    it.each(['firstName', 'lastName'] as const)(
      '%s из пробелов блокирует «Create account»',
      (field) => {
        create({ ...VALID, [field]: '   ' });
        expect(finishButton().getAttribute('aria-disabled')).toBe('true');
        component.onFinish();
        httpMock.expectNone(REGISTER);
      },
    );
  });

  describe('показ пароля и подсказка', () => {
    const toggles = () =>
      [
        ...fixture.nativeElement.querySelectorAll('app-password-toggle button'),
      ] as HTMLButtonElement[];

    it('две кнопки с именами по объекту, aria-pressed=false, type=button; поля скрыты', () => {
      create();
      expect(toggles().map((b) => b.getAttribute('aria-label'))).toEqual([
        'Show password',
        'Show password confirmation',
      ]);
      for (const b of toggles()) {
        expect(b.getAttribute('aria-pressed')).toBe('false');
        expect(b.getAttribute('type')).toBe('button');
      }
      expect(passwordInput().type).toBe('password');
      expect(confirmInput().type).toBe('password');
      expect(passwordInput().getAttribute('autocomplete')).toBe('new-password');
      expect(confirmInput().getAttribute('autocomplete')).toBe('new-password');
    });

    it('каждая кнопка переключает только своё поле; фокус остаётся на кнопке; запроса нет', () => {
      create();
      toggles()[0].focus();
      toggles()[0].click();
      fixture.detectChanges();
      expect(passwordInput().type).toBe('text');
      expect(confirmInput().type).toBe('password');
      expect(toggles()[0].getAttribute('aria-pressed')).toBe('true');
      expect(toggles()[1].getAttribute('aria-pressed')).toBe('false');
      expect(document.activeElement).toBe(toggles()[0]);

      toggles()[1].click();
      fixture.detectChanges();
      expect(confirmInput().type).toBe('text');
      httpMock.expectNone(REGISTER);
    });

    it('подсказка есть только под «Password» и связана с полем через aria-describedby', () => {
      create();
      const hints = [...fixture.nativeElement.querySelectorAll('mat-hint')] as HTMLElement[];
      expect(hints).toHaveLength(1);
      expect(visibleText(hints[0])).toBe(
        'At least 8 characters. A phrase of several words works well.',
      );
      expect((passwordInput().getAttribute('aria-describedby') ?? '').split(' ')).toContain(
        hints[0].id,
      );
      expect(confirmInput().getAttribute('aria-describedby') ?? '').not.toContain(hints[0].id);
    });

    it('порядок Tab: кнопка показа сразу после своего поля', () => {
      create();
      const order = [
        ...fixture.nativeElement.querySelectorAll(
          'input:not([hidden]), app-password-toggle button',
        ),
      ] as HTMLElement[];
      expect(order.map((el) => el.getAttribute('name') ?? el.getAttribute('aria-label'))).toEqual([
        'firstName',
        'lastName',
        'password',
        'Show password',
        'confirmPassword',
        'Show password confirmation',
      ]);
    });
  });

  describe('PASSWORD_TOO_COMMON / PASSWORD_PERSONAL: ошибка поля, а не области формы', () => {
    it.each([
      ['PASSWORD_TOO_COMMON', 'This password is too common. Choose another one'],
      [
        'PASSWORD_PERSONAL',
        'Password is based on your name, email or "Gravis". Choose another one',
      ],
    ])('%s', (code, text) => {
      create();
      component.onFinish();
      httpMock
        .expectOne(REGISTER)
        .flush({ error: 'x', code }, { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();

      expect(visibleText(fixture.nativeElement.querySelector('mat-error'))).toBe(text);
      expect(passwordInput().getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(passwordInput());
      expect(alertText()).toBe('');
      expect(navigate).not.toHaveBeenCalled();
      expect(flows.register.token()).toBe('vt');
      expect(component.isSubmitting()).toBe(false);

      // ошибка снимается правкой поля, и можно отправить снова
      typeInto(passwordInput(), 'another password');
      typeInto(confirmInput(), 'another password');
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('mat-error')).toBeNull();
      expect(finishButton().getAttribute('aria-disabled')).toBeNull();
    });
  });

  describe('имена: required и скрытое поле username', () => {
    it.each(['firstName', 'lastName'])('%s помечено обязательным (звёздочка Material)', (name) => {
      create();
      const input = fixture.nativeElement.querySelector(
        `input[name="${name}"]`,
      ) as HTMLInputElement;
      expect(input.required).toBe(true);
    });

    it('username для менеджера паролей: email флоу, hidden, вне формы данных', () => {
      create();
      const u = fixture.nativeElement.querySelector('input[name="username"]') as HTMLInputElement;
      expect(u.value).toBe('x@y.co');
      expect(u.hidden).toBe(true);
      expect(u.readOnly).toBe(true);
      expect(u.getAttribute('autocomplete')).toBe('username');
      expect(component.form.value).not.toHaveProperty('username');

      component.onFinish();
      const req = httpMock.expectOne(REGISTER);
      expect(req.request.body).not.toHaveProperty('username');
      req.flush({ token: 'a', user: USER });
    });
  });

  describe('«Back»', () => {
    const backButton = () =>
      fixture.nativeElement.querySelector('.nav button[mat-button]') as HTMLButtonElement;

    it('ведёт на /auth/register/email, подтверждение сброшено, адрес сохранён для поля email', () => {
      create();
      backButton().click();

      expect(navigate).toHaveBeenCalledWith(['/auth/register/email']);
      expect(flows.register.token()).toBeNull();
      expect(flows.register.email()).toBe('x@y.co');
      expect(flows.register.draft()).toBe('x@y.co');
    });

    it('кнопка type="button" в карточке, шаг 3 из 3, «Create account» на всю ширину; подтверждение не затрагивает сброс', () => {
      flows.reset.token.set('rt');
      create();
      expect(backButton().getAttribute('type')).toBe('button');
      expect(finishButton().classList.contains('w-full')).toBe(true);
      expect(visibleText(finishButton())).toBe('Create account');
      expect(fixture.nativeElement.querySelector('.nav').contains(backButton())).toBe(true);
      expect(visibleText(fixture.nativeElement.querySelector('.step'))).toBe('Step 3 of 3');
      backButton().click();
      expect(flows.reset.token()).toBe('rt');
    });

    it('во время запроса Back aria-disabled и не срабатывает', () => {
      create();
      component.onFinish();
      fixture.detectChanges();
      expect(backButton().getAttribute('aria-disabled')).toBe('true');
      backButton().click();
      expect(navigate).not.toHaveBeenCalled();
      httpMock.expectOne(REGISTER).flush({ token: 'a', user: USER });
    });
  });
});
