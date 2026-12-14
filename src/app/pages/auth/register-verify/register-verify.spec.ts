import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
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

  beforeEach(() => {
    stubWebStorage();
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate } },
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

  const button = () =>
    fixture.nativeElement.querySelector('button[mat-flat-button]') as HTMLButtonElement;
  const input = () => fixture.nativeElement.querySelector('input') as HTMLInputElement;
  const form = () => fixture.nativeElement.querySelector('form') as HTMLFormElement;
  const alertText = () =>
    (fixture.nativeElement.querySelector('[role="alert"]') as HTMLElement).textContent!.trim();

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
    expect(component.formError()).toBe('');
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

  it('verified:false -> остаёмся на шаге, ошибка на контроле и фокус в поле, без role=alert', () => {
    submit('123456');
    httpMock.expectOne(VERIFY).flush({ verified: false });
    fixture.detectChanges();

    expect(navigate).not.toHaveBeenCalled();
    // Без role=alert: иначе тройное объявление (alert + live-подвал поля + фокус).
    expect(alertText()).toBe('');
    expect(component.formError()).toBe('');
    expect(component.codeControl.hasError('invalidCode')).toBe(true);
    expect(input().getAttribute('aria-invalid')).toBe('true');
    expect(fixture.nativeElement.textContent).toContain('Code is incorrect or expired');
    expect(document.activeElement).toBe(input());
    // Правка значения снимает ошибку контрола.
    component.codeControl.setValue('654321');
    expect(component.codeControl.hasError('invalidCode')).toBe(false);
    expect(auth.emailVerified()).toBe(false);
    expect(component.isSubmitting()).toBe(false);
  });

  it.each([
    ['сетевая ошибка', 0],
    ['500', 500],
  ])('%s -> inline «Failed to verify code», без перехода', (_name, status) => {
    submit('123456');
    const req = httpMock.expectOne(VERIFY);
    if (status === 0) req.error(new ProgressEvent('error'));
    else req.flush(null, { status, statusText: 'Err' });

    expect(navigate).not.toHaveBeenCalled();
    fixture.detectChanges();
    expect(alertText()).toBe('Failed to verify code');
    expect(component.isSubmitting()).toBe(false);
  });

  it('submit формы (Enter): невалидный код не отправляется, валидный — да, дубль гасится', () => {
    form().dispatchEvent(new Event('submit'));
    httpMock.expectNone(VERIFY);
    expect(button().getAttribute('aria-disabled')).toBe('true');

    component.codeControl.setValue('123456');
    form().dispatchEvent(new Event('submit'));
    form().dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(button().disabled).toBe(false);
    expect(button().getAttribute('aria-disabled')).toBe('true');
    httpMock.expectOne(VERIFY).flush({ verified: true });
  });

  it('поле кода: name и autocapitalize, у страницы h1', () => {
    expect(input().getAttribute('name')).toBe('code');
    expect(input().getAttribute('autocapitalize')).toBe('none');
    expect(fixture.nativeElement.querySelector('mat-card-title h1')).toBeTruthy();
  });

  it('невалидный submit: поле touched с ошибкой и фокус на нём', () => {
    form().dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(component.codeControl.touched).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Code is required');
    expect(document.activeElement).toBe(input());
  });

  it('formError сбрасывается при правке кода', () => {
    submit('123456');
    httpMock.expectOne(VERIFY).flush(null, { status: 500, statusText: 'Err' });
    expect(component.formError()).toBe('Failed to verify code');
    component.codeControl.setValue('654321');
    expect(component.formError()).toBe('');
  });

  it('после ошибки можно ввести код ещё раз', () => {
    submit('123456');
    httpMock.expectOne(VERIFY).flush(null, { status: 500, statusText: 'Err' });
    submit('654321');
    httpMock.expectOne(VERIFY).flush({ verified: true, verificationToken: 'vt' });
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});
