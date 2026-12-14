import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AuthService } from '../../../services/auth';
import { stubWebStorage } from '../../../testing/memory-storage';
import { RegisterDetails } from './register-details';

const REGISTER = 'http://localhost:3000/api/auth/register';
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
    auth.pendingEmail.set('x@y.co');
    auth.emailVerified.set(true);
    auth.verificationToken.set('vt');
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
  const confirmInput = () =>
    fixture.nativeElement.querySelector('input[name="confirmPassword"]') as HTMLInputElement;

  describe('Finish disabled, пока форма невалидна', () => {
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
      expect(fixture.nativeElement.querySelector('mat-card-title h1')).toBeTruthy();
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
      expect(auth.pendingEmail()).toBe('');
      expect(component.isSubmitting()).toBe(false);
    });

    it('старый API без токена: поле verificationToken в запросе отсутствует', () => {
      auth.verificationToken.set(null);
      create();
      component.onFinish();
      const req = httpMock.expectOne(REGISTER);
      expect('verificationToken' in req.request.body).toBe(false);
      req.flush({ token: 'access', user: USER });
    });
  });

  describe('ошибки register', () => {
    it('400 «Email not verified»: токен и emailVerified сброшены, snackbar, переход на шаг email', () => {
      create();
      component.onFinish();
      httpMock
        .expectOne(REGISTER)
        .flush({ error: 'Email not verified' }, { status: 400, statusText: 'Bad Request' });

      expect(auth.verificationToken()).toBeNull();
      expect(auth.emailVerified()).toBe(false);
      expect(open).toHaveBeenCalledWith(
        'Verification expired, please confirm your email again',
        'Close',
        { politeness: 'assertive' },
      );
      expect(navigate).toHaveBeenCalledWith(['/auth/register/email']);
      expect(navigate).not.toHaveBeenCalledWith(['/category']);
      expect(component.isSubmitting()).toBe(false);
    });

    it('400 с другим текстом (напр. Validation failed) — inline-ошибка, без сброса и перехода', () => {
      create();
      component.onFinish();
      httpMock
        .expectOne(REGISTER)
        .flush({ error: 'Validation failed' }, { status: 400, statusText: 'Bad Request' });

      fixture.detectChanges();
      expect(alertText()).toBe('Validation failed');
      expect(open).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
      expect(auth.emailVerified()).toBe(true);
      expect(auth.verificationToken()).toBe('vt');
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
      expect(auth.pendingEmail()).toBe('x@y.co');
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
});
