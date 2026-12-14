import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from '../../../services/auth';
import { stubWebStorage } from '../../../testing/memory-storage';
import { Login } from './login';

const LOGIN = 'http://localhost:3000/api/auth/login';
const USER = { id: 'u1', email: 'a@b.co', firstName: 'Ann', lastName: 'Lee' };

describe('Login', () => {
  let fixture: ComponentFixture<Login>;
  let component: Login;
  let auth: AuthService;
  let httpMock: HttpTestingController;
  let navigate: ReturnType<typeof vi.fn>;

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
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withXhr()), provideHttpClientTesting()],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true) as never;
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

  it('у страницы есть h1 и поля с name', () => {
    create('', '');
    expect(fixture.nativeElement.querySelector('mat-card-title h1').textContent).toContain(
      'Welcome back',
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
});
