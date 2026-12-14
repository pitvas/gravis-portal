import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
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
  let open: ReturnType<typeof vi.fn>;

  function create(email: string, password: string): void {
    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;
    component.form.patchValue({ email, password });
    fixture.detectChanges();
  }

  beforeEach(() => {
    stubWebStorage();
    open = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: MatSnackBar, useValue: { open } },
      ],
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
    expect(fixture.nativeElement.querySelector('button[mat-flat-button]').disabled).toBe(true);
    component.onLogin();
    httpMock.expectNone(LOGIN);
  });

  it('успех: сессия сохранена, переход на /category', () => {
    create('a@b.co', 'pw');
    component.onLogin();
    const req = httpMock.expectOne(LOGIN);
    expect(req.request.body).toEqual({ email: 'a@b.co', password: 'pw' });
    req.flush({ token: 'access', user: USER });

    expect(auth.token()).toBe('access');
    expect(navigate).toHaveBeenCalledWith(['/category']);
    expect(open).not.toHaveBeenCalled();
    expect(component.isSubmitting()).toBe(false);
  });

  it('401: snackbar с текстом API «Invalid credentials», без перехода', () => {
    create('a@b.co', 'bad');
    component.onLogin();
    httpMock
      .expectOne(LOGIN)
      .flush({ error: 'Invalid credentials' }, { status: 401, statusText: 'Unauthorized' });

    expect(open).toHaveBeenCalledWith('Invalid credentials', 'Close', { duration: 3000 });
    expect(navigate).not.toHaveBeenCalled();
    expect(auth.token()).toBeNull();
    expect(component.isSubmitting()).toBe(false);
  });

  it('ответ без тела (сеть): запасной текст «Invalid email or password»', () => {
    create('a@b.co', 'pw');
    component.onLogin();
    httpMock.expectOne(LOGIN).error(new ProgressEvent('error'));
    expect(open).toHaveBeenCalledWith('Invalid email or password', 'Close', { duration: 3000 });
  });
});
