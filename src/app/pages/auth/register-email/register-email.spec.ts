import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { stubWebStorage } from '../../../testing/memory-storage';
import { RegisterEmail } from './register-email';

const SEND = 'http://localhost:3000/api/auth/send-code';

describe('RegisterEmail', () => {
  let fixture: ComponentFixture<RegisterEmail>;
  let component: RegisterEmail;
  let httpMock: HttpTestingController;
  let navigate: ReturnType<typeof vi.fn>;

  const button = () =>
    fixture.nativeElement.querySelector('button[mat-flat-button]') as HTMLButtonElement;
  const form = () => fixture.nativeElement.querySelector('form') as HTMLFormElement;
  const alertText = () =>
    (fixture.nativeElement.querySelector('[role="alert"]') as HTMLElement).textContent!.trim();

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
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RegisterEmail);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
    vi.unstubAllGlobals();
  });

  it('невалидный email: submit не шлёт запрос, кнопка aria-disabled', () => {
    component.emailControl.setValue('nope');
    fixture.detectChanges();
    form().dispatchEvent(new Event('submit'));
    httpMock.expectNone(SEND);
    expect(button().getAttribute('aria-disabled')).toBe('true');
  });

  it('submit валидного email: один запрос даже при двойной отправке, переход на verify', () => {
    component.emailControl.setValue('a@b.co');
    form().dispatchEvent(new Event('submit'));
    form().dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(button().disabled).toBe(false);
    expect(button().getAttribute('aria-disabled')).toBe('true');

    const req = httpMock.expectOne(SEND);
    expect(req.request.body).toEqual({ email: 'a@b.co' });
    req.flush({ success: true });
    expect(navigate).toHaveBeenCalledWith(['/auth/register/verify']);
  });

  it('ошибка отправки: inline role=alert, без перехода', () => {
    component.emailControl.setValue('a@b.co');
    form().dispatchEvent(new Event('submit'));
    httpMock.expectOne(SEND).flush(null, { status: 502, statusText: 'Bad Gateway' });
    fixture.detectChanges();
    expect(alertText()).toBe('Failed to send verification code');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('пустая форма: Enter помечает поле, показывает ошибку и фокусирует его', () => {
    form().dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    expect(fixture.nativeElement.textContent).toContain('Email is required');
    expect(document.activeElement).toBe(input);
  });

  it('formError сбрасывается при правке email', () => {
    component.emailControl.setValue('a@b.co');
    form().dispatchEvent(new Event('submit'));
    httpMock.expectOne(SEND).flush(null, { status: 502, statusText: 'x' });
    expect(component.formError()).not.toBe('');
    component.emailControl.setValue('c@d.co');
    expect(component.formError()).toBe('');
  });

  it('поле email: name, spellcheck=false, autocapitalize=none; есть h1', () => {
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    expect(input.getAttribute('name')).toBe('email');
    expect(input.getAttribute('spellcheck')).toBe('false');
    expect(input.getAttribute('autocapitalize')).toBe('none');
    expect(fixture.nativeElement.querySelector('mat-card-title h1')).toBeTruthy();
  });
});
