import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AuthService } from '../../../services/auth';
import { stubWebStorage } from '../../../testing/memory-storage';
import { RegisterVerify } from './register-verify';

const VERIFY = 'http://localhost:3000/api/auth/verify-code';

// Берём настоящий AuthService + HttpTestingController: так проверяется и страница,
// и то, что tap в verifyCode реально кладёт emailVerified/токен в сервис
// (на этом держится emailVerifiedGuard). Роутер и snackbar — шпионы.
describe('RegisterVerify', () => {
  let fixture: ComponentFixture<RegisterVerify>;
  let component: RegisterVerify;
  let auth: AuthService;
  let httpMock: HttpTestingController;
  let navigate: ReturnType<typeof vi.fn>;
  let open: ReturnType<typeof vi.fn>;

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
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RegisterVerify);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
    vi.unstubAllGlobals();
  });

  function submit(code: string): void {
    component.codeControl.setValue(code);
    component.onNext();
  }

  describe('валидация кода (Next disabled)', () => {
    it.each(['', '12345', '1234567', 'abcdef', '12 456'])(
      'код «%s» невалиден и не шлёт запрос',
      (code) => {
        submit(code);
        expect(component.codeControl.invalid).toBe(true);
        httpMock.expectNone(VERIFY);
      },
    );

    it('ровно 6 цифр — валиден', () => {
      component.codeControl.setValue('012345');
      expect(component.codeControl.valid).toBe(true);
    });
  });

  it('verified:true + токен -> navigate на details, токен и emailVerified в сервисе', () => {
    submit('123456');
    expect(component.isSubmitting()).toBe(true);

    const req = httpMock.expectOne(VERIFY);
    expect(req.request.body).toEqual({ email: 'x@y.co', code: '123456' });
    req.flush({ verified: true, verificationToken: 'vt' });

    expect(navigate).toHaveBeenCalledWith(['/auth/register/details']);
    expect(open).not.toHaveBeenCalled();
    expect(auth.emailVerified()).toBe(true);
    expect(auth.verificationToken()).toBe('vt');
    expect(component.isSubmitting()).toBe(false);
  });

  it('verified:true без токена (старый API) всё равно ведёт на details', () => {
    submit('123456');
    httpMock.expectOne(VERIFY).flush({ verified: true });
    expect(navigate).toHaveBeenCalledWith(['/auth/register/details']);
    expect(auth.verificationToken()).toBeNull();
    expect(auth.emailVerified()).toBe(true);
  });

  it('verified:false -> остаёмся на шаге, snackbar «Invalid verification code»', () => {
    submit('123456');
    httpMock.expectOne(VERIFY).flush({ verified: false });

    expect(navigate).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledWith('Invalid verification code', 'Close', { duration: 3000 });
    expect(auth.emailVerified()).toBe(false);
    expect(component.isSubmitting()).toBe(false);
  });

  it.each([
    ['сетевая ошибка', 0],
    ['500', 500],
  ])('%s -> snackbar «Failed to verify code», без перехода', (_name, status) => {
    submit('123456');
    const req = httpMock.expectOne(VERIFY);
    if (status === 0) req.error(new ProgressEvent('error'));
    else req.flush(null, { status, statusText: 'Err' });

    expect(navigate).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledWith('Failed to verify code', 'Close', { duration: 3000 });
    expect(component.isSubmitting()).toBe(false);
  });

  it('после ошибки можно ввести код ещё раз', () => {
    submit('123456');
    httpMock.expectOne(VERIFY).flush(null, { status: 500, statusText: 'Err' });
    submit('654321');
    httpMock.expectOne(VERIFY).flush({ verified: true, verificationToken: 'vt' });
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});
