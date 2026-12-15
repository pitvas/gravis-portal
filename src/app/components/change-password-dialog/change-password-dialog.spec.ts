import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { AuthResponse, AuthService } from '../../services/auth';
import { NotifyService } from '../../services/notify';
import { MemoryStorage, stubWebStorage } from '../../testing/memory-storage';
import { typeInto, visibleText } from '../../testing/dom';
import { ChangePasswordDialog } from './change-password-dialog';

const USER = { id: 'u1', email: 'ann@lee.co', firstName: 'Ann', lastName: 'Lee' };
const CURRENT = 'old-secret-phrase';
const NEXT = 'brand new phrase';

function apiError(status: number, code?: string, retryAfter?: string): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    error: code ? { error: 'x', code } : { error: 'x' },
    headers: retryAfter ? new HttpHeaders({ 'Retry-After': retryAfter }) : undefined,
  });
}

describe('ChangePasswordDialog', () => {
  let fixture: ComponentFixture<ChangePasswordDialog>;
  let request: Subject<AuthResponse>;
  let changePassword: ReturnType<typeof vi.fn>;
  let success: ReturnType<typeof vi.fn>;
  let close: ReturnType<typeof vi.fn>;
  let dialogRef: { close: ReturnType<typeof vi.fn>; disableClose: boolean };
  let authenticated: ReturnType<typeof signal<boolean>>;

  const el = () => fixture.nativeElement as HTMLElement;
  const field = (name: string) => el().querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
  const form = () => el().querySelector('form')!;
  const submitButton = () => el().querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const cancelButton = () => el().querySelector<HTMLButtonElement>('button[mat-dialog-close]')!;
  const alert = () => el().querySelector('[role="alert"]')!;
  const live = () => el().querySelector('[role="status"]')!;
  const errors = () => [...el().querySelectorAll('mat-error')].map((e) => visibleText(e));

  function create(): void {
    request = new Subject<AuthResponse>();
    changePassword = vi.fn(() => request);
    success = vi.fn();
    close = vi.fn();
    dialogRef = { close, disableClose: false };
    authenticated = signal(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialogRef, useValue: dialogRef },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal(USER),
            isAuthenticated: authenticated,
            changePassword,
          },
        },
        { provide: NotifyService, useValue: { success } },
      ],
    });
    fixture = TestBed.createComponent(ChangePasswordDialog);
    fixture.detectChanges();
  }

  function fill(current = CURRENT, next = NEXT, confirm = next): void {
    typeInto(field('currentPassword'), current);
    typeInto(field('password'), next);
    typeInto(field('confirmPassword'), confirm);
    fixture.detectChanges();
  }

  function submit(): void {
    form().dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  // Заполненная форма, отправленная и ответившая ошибкой.
  function failWith(err: HttpErrorResponse): void {
    fill();
    submit();
    request.error(err);
    fixture.detectChanges();
  }

  beforeEach(() => stubWebStorage());
  afterEach(() => vi.unstubAllGlobals());

  describe('разметка', () => {
    beforeEach(create);

    it('заголовок Title Case, три поля с нужными autocomplete и именами кнопок показа', () => {
      expect(el().querySelector('h2')!.textContent).toBe('Change Password');
      expect(field('currentPassword').autocomplete).toBe('current-password');
      expect(field('password').autocomplete).toBe('new-password');
      expect(field('confirmPassword').autocomplete).toBe('new-password');
      for (const name of ['currentPassword', 'password', 'confirmPassword']) {
        expect(field(name).type).toBe('password');
      }
      const toggles = [...el().querySelectorAll('app-password-toggle button')].map((b) =>
        b.getAttribute('aria-label'),
      );
      expect(toggles).toEqual([
        'Show current password',
        'Show new password',
        'Show new password confirmation',
      ]);
    });

    it('скрытое поле username с email пользователя стоит перед паролями и не в Tab-порядке', () => {
      const username = field('username');
      expect(username.value).toBe(USER.email);
      expect(username.autocomplete).toBe('username');
      expect(username.hidden).toBe(true);
      expect(
        username.compareDocumentPosition(field('currentPassword')) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('подсказка только под «New password»', () => {
      const hints = [...el().querySelectorAll('mat-hint')];
      expect(hints.map(visibleText)).toEqual([
        'At least 8 characters. A phrase of several words works well.',
      ]);
      expect(field('password').closest('mat-form-field')!.contains(hints[0])).toBe(true);
      expect(field('password').closest('mat-form-field')!.className).toContain('mb-2');
    });

    it('кнопка действия «Change» вне формы, связана атрибутом form, aria-disabled, не disabled', () => {
      expect(form().id).toBe('change-password-form');
      expect(form().contains(submitButton())).toBe(false);
      expect(submitButton().getAttribute('form')).toBe('change-password-form');
      expect(visibleText(submitButton())).toBe('Change');
      expect(submitButton().disabled).toBe(false);
      expect(submitButton().getAttribute('aria-disabled')).toBe('true');
      expect(visibleText(cancelButton())).toBe('Cancel');
    });

    it('область ошибки вне прокручиваемого content и пуста', () => {
      expect(alert()).not.toBeNull();
      expect(el().querySelector('mat-dialog-content')!.contains(alert())).toBe(false);
      expect(visibleText(alert())).toBe('');
      expect(live().textContent!.trim()).toBe('');
    });

    it('показ пароля переключает только своё поле', () => {
      const buttons = el().querySelectorAll<HTMLButtonElement>('app-password-toggle button');
      buttons[1].click();
      fixture.detectChanges();
      expect(field('currentPassword').type).toBe('password');
      expect(field('password').type).toBe('text');
      expect(field('confirmPassword').type).toBe('password');
      expect(buttons[1].getAttribute('aria-pressed')).toBe('true');
    });
  });

  describe('валидация', () => {
    beforeEach(create);

    it('пустая форма: submit не шлёт запрос, помечает поля, фокус в «Current password»', () => {
      submit();
      expect(changePassword).not.toHaveBeenCalled();
      expect(close).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(field('currentPassword'));
      expect(errors()).toEqual([
        'Current password is required',
        'New password is required',
        'Please confirm your new password',
      ]);
    });

    it('короткий новый пароль: ошибка длины, «Change» остаётся aria-disabled', () => {
      fill(CURRENT, 'short', 'short');
      submit();
      expect(changePassword).not.toHaveBeenCalled();
      expect(errors()).toContain('Password must be at least 8 characters');
      expect(submitButton().getAttribute('aria-disabled')).toBe('true');
    });

    it('слишком длинный новый пароль', () => {
      const long = 'a'.repeat(129);
      fill(CURRENT, long, long);
      submit();
      expect(errors()).toContain('Max 128 characters');
    });

    it('несовпадение: aria-invalid на подтверждении и текст ошибки, фокус на нём', () => {
      fill(CURRENT, NEXT, 'another phrase');
      submit();
      expect(changePassword).not.toHaveBeenCalled();
      expect(field('confirmPassword').getAttribute('aria-invalid')).toBe('true');
      expect(errors()).toContain('Passwords do not match');
    });

    it('валидная форма: «Change» перестаёт быть aria-disabled', () => {
      fill();
      expect(submitButton().getAttribute('aria-disabled')).not.toBe('true');
    });
  });

  describe('отправка', () => {
    beforeEach(create);

    it('шлёт текущий и новый пароль; закрытие и snackbar только после успеха', () => {
      fill();
      submit();
      expect(changePassword).toHaveBeenCalledWith(CURRENT, NEXT);
      expect(close).not.toHaveBeenCalled();
      expect(success).not.toHaveBeenCalled();

      request.next({ token: 't', user: USER });
      expect(success).toHaveBeenCalledWith('Password changed. Other devices were signed out');
      expect(close).toHaveBeenCalledWith(true);
    });

    it('во время запроса: оверлей, readonly полей, disableClose, Cancel disabled, статус, фокус на месте', () => {
      fill();
      field('password').focus();
      submit();

      const overlay = el().querySelector('.dialog-saving-overlay')!;
      expect(overlay.querySelector('mat-progress-spinner')!.getAttribute('aria-hidden')).toBe(
        'true',
      );
      expect(dialogRef.disableClose).toBe(true);
      expect(cancelButton().disabled).toBe(true);
      for (const name of ['currentPassword', 'password', 'confirmPassword']) {
        expect(field(name).readOnly).toBe(true);
      }
      expect(submitButton().getAttribute('aria-disabled')).toBe('true');
      expect(live().textContent!.trim()).toBe('Changing password…');
      expect(document.activeElement).toBe(field('password'));
    });

    it('Enter/повторный submit во время запроса не шлёт второй запрос', () => {
      fill();
      submit();
      submit();
      form().dispatchEvent(new Event('submit'));
      expect(changePassword).toHaveBeenCalledTimes(1);
    });

    it('после ошибки повторный submit шлёт новый запрос и при успехе закрывает диалог', () => {
      failWith(apiError(500));
      request = new Subject<AuthResponse>();
      submit();
      expect(changePassword).toHaveBeenCalledTimes(2);
      request.next({ token: 't', user: USER });
      expect(close).toHaveBeenCalledWith(true);
      expect(success).toHaveBeenCalledTimes(1);
    });

    it('запись не отменяется закрытием диалога: подписка на запрос жива после destroy', () => {
      fill();
      submit();
      fixture.destroy();
      expect(request.observed).toBe(true);
    });

    it('ошибка после уничтожения диалога: ни сообщений, ни падения', () => {
      fill();
      submit();
      fixture.destroy();
      request.error(apiError(500));
      expect(success).not.toHaveBeenCalled();
      expect(close).not.toHaveBeenCalled();
    });

    it('Enter на невалидной форме: запроса нет', () => {
      fill(CURRENT, NEXT, 'mismatch');
      submit();
      expect(changePassword).not.toHaveBeenCalled();
      expect(dialogRef.disableClose).toBe(false);
    });

    it('ответ после уничтожения диалога: snackbar есть (пароль сменён), второго close нет', () => {
      fill();
      submit();
      fixture.destroy();
      request.next({ token: 't', user: USER });
      expect(success).toHaveBeenCalledTimes(1);
      expect(close).not.toHaveBeenCalled();
    });
  });

  describe('ошибки API', () => {
    beforeEach(create);

    it('CURRENT_PASSWORD_INVALID: mat-error на первом поле, фокус в нём, значения не очищены, alert пуст', () => {
      failWith(apiError(400, 'CURRENT_PASSWORD_INVALID'));

      expect(errors()).toEqual(['Current password is incorrect']);
      expect(field('currentPassword').getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(field('currentPassword'));
      expect(field('currentPassword').value).toBe(CURRENT);
      expect(field('password').value).toBe(NEXT);
      expect(field('confirmPassword').value).toBe(NEXT);
      expect(visibleText(alert())).toBe('');
      expect(close).not.toHaveBeenCalled();
      // Диалог снова доступен: можно править и закрывать.
      expect(dialogRef.disableClose).toBe(false);
      expect(cancelButton().disabled).toBe(false);
      expect(field('currentPassword').readOnly).toBe(false);
      expect(el().querySelector('.dialog-saving-overlay')).toBeNull();
    });

    it('CURRENT_PASSWORD_INVALID снимается правкой поля, после чего форму можно отправить снова', () => {
      failWith(apiError(400, 'CURRENT_PASSWORD_INVALID'));
      expect(submitButton().getAttribute('aria-disabled')).toBe('true');

      typeInto(field('currentPassword'), CURRENT + '1');
      fixture.detectChanges();
      expect(errors()).toEqual([]);
      expect(submitButton().getAttribute('aria-disabled')).not.toBe('true');

      request = new Subject<AuthResponse>();
      submit();
      expect(changePassword).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['PASSWORD_TOO_COMMON', 'This password is too common. Choose another one'],
      [
        'PASSWORD_PERSONAL',
        'Password is based on your name, email or "Gravis". Choose another one',
      ],
    ])('%s: mat-error на «New password», фокус в нём, alert пуст', (code, text) => {
      failWith(apiError(400, code));

      expect(errors()).toEqual([text]);
      expect(field('password').getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(field('password'));
      expect(visibleText(alert())).toBe('');
      expect(field('password').value).toBe(NEXT);
      // Подсказка уступила место ошибке (штатное поведение mat-form-field).
      expect(el().querySelector('mat-hint')).toBeNull();

      typeInto(field('password'), NEXT + ' two');
      typeInto(field('confirmPassword'), NEXT + ' two');
      fixture.detectChanges();
      expect(errors()).toEqual([]);
    });

    it('LOGIN_LOCKED: текст диалога (без «reset your password») с минутами из Retry-After', () => {
      failWith(apiError(429, 'LOGIN_LOCKED', '90'));
      expect(visibleText(alert())).toBe('Too many failed attempts. Try again in 2 min.');
      expect(errors()).toEqual([]);
    });

    it('PASSWORD_DISABLED: «Sign out and reset your password»', () => {
      failWith(apiError(403, 'PASSWORD_DISABLED'));
      expect(visibleText(alert())).toBe(
        'Sign-in is disabled after too many failed attempts. Sign out and reset your password to continue.',
      );
    });

    it('RATE_LIMITED: текст из общей таблицы', () => {
      failWith(apiError(429, 'RATE_LIMITED', '600'));
      expect(visibleText(alert())).toBe('Too many requests. Try again in 10 min.');
    });

    it.each([
      ['500', apiError(500)],
      ['сеть', new HttpErrorResponse({ status: 0 })],
      ['таймаут', Object.assign(new Error('Timeout'), { name: 'TimeoutError' })],
    ])('%s: общий текст сбоя в области ошибки, поля не тронуты', (_name, err) => {
      failWith(err as HttpErrorResponse);
      expect(visibleText(alert())).toBe('Failed to change password. Please try again.');
      expect(errors()).toEqual([]);
      expect(field('currentPassword').value).toBe(CURRENT);
      expect(dialogRef.disableClose).toBe(false);
    });

    it('ошибка запроса снимается правкой любого поля и новой отправкой', () => {
      failWith(apiError(500));
      typeInto(field('confirmPassword'), NEXT);
      fixture.detectChanges();
      expect(visibleText(alert())).toBe('');

      request = new Subject<AuthResponse>();
      submit();
      request.error(apiError(500));
      fixture.detectChanges();
      expect(visibleText(alert())).not.toBe('');
      request = new Subject<AuthResponse>();
      submit();
      expect(visibleText(alert())).toBe('');
    });

    it('сессия потеряна: сообщений нет (диалог закроет MainLayout), поля не очищаются', () => {
      fill();
      submit();
      authenticated.set(false);
      request.error(apiError(401));
      fixture.detectChanges();
      expect(visibleText(alert())).toBe('');
      expect(errors()).toEqual([]);
      expect(success).not.toHaveBeenCalled();
    });
  });

  describe('секреты', () => {
    beforeEach(create);

    it('значения полей не попадают в хранилища, результат закрытия и данные диалога', () => {
      fill();
      submit();
      request.error(apiError(500));
      fixture.detectChanges();
      request = new Subject<AuthResponse>();
      submit();
      request.next({ token: 't', user: USER });

      for (const store of [localStorage, sessionStorage] as MemoryStorage[]) {
        const dump = JSON.stringify(store.dump());
        expect(dump).not.toContain(CURRENT);
        expect(dump).not.toContain(NEXT);
      }
      expect(close).toHaveBeenCalledWith(true);
      expect(JSON.stringify(success.mock.calls)).not.toContain(NEXT);
    });
  });
});
