import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import {
  apiErrorCode,
  authErrorMessage,
  passwordPolicyMessage,
  retryAfterSeconds,
  retryMinutes,
} from './auth-errors';

function apiError(code: string | undefined, retryAfter?: string, status = 429): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    error: { error: 'x', ...(code ? { code } : {}) },
    headers: retryAfter === undefined ? undefined : new HttpHeaders({ 'Retry-After': retryAfter }),
  });
}

describe('тексты ошибок по code', () => {
  describe('N = max(1, ceil(Retry-After / 60))', () => {
    it.each([
      [0, 1],
      [1, 1],
      [59, 1],
      [60, 1],
      [61, 2],
      [120, 2],
      [121, 3],
      [3600, 60],
    ])('%i с -> %i мин', (seconds, minutes) => {
      expect(retryMinutes(seconds)).toBe(minutes);
    });

    it('в тексте RATE_LIMITED', () => {
      expect(authErrorMessage(apiError('RATE_LIMITED', '61'), 'x')).toBe(
        'Too many requests. Try again in 2 min.',
      );
    });
  });

  it.each([
    ['LOGIN_LOCKED', 'Too many failed attempts. Try again in 3 min or reset your password.'],
    [
      'PASSWORD_DISABLED',
      'Sign-in is disabled after too many failed attempts. Reset your password to continue.',
    ],
    ['RATE_LIMITED', 'Too many requests. Try again in 3 min.'],
    ['CODE_HOURLY_LIMIT', 'Too many codes requested for this email. Try again in 3 min.'],
  ])('%s', (code, text) => {
    expect(authErrorMessage(apiError(code, '180'), 'fallback')).toBe(text);
  });

  describe('нет заголовка Retry-After', () => {
    it.each(['LOGIN_LOCKED', 'RATE_LIMITED', 'CODE_HOURLY_LIMIT'])(
      '%s: «later» вместо NaN',
      (code) => {
        const text = authErrorMessage(apiError(code), 'fallback');
        expect(text).toContain('Try again later');
        expect(text).not.toMatch(/NaN|undefined|null/);
      },
    );

    it.each(['', '  ', 'abc', '-5', 'Wed, 21 Oct 2026 07:28:00 GMT'])(
      'мусор «%s» в заголовке не даёт NaN',
      (raw) => {
        expect(retryAfterSeconds(apiError('RATE_LIMITED', raw))).toBeNull();
        expect(authErrorMessage(apiError('RATE_LIMITED', raw), 'f')).toBe(
          'Too many requests. Try again later.',
        );
      },
    );
  });

  it('код вне таблицы, сеть и ответ без тела — запасной текст', () => {
    expect(authErrorMessage(apiError('SOMETHING_NEW'), 'Failed to verify code')).toBe(
      'Failed to verify code',
    );
    expect(authErrorMessage(apiError(undefined, undefined, 500), 'Failed')).toBe('Failed');
    expect(authErrorMessage(new ProgressEvent('error'), 'Failed')).toBe('Failed');
    expect(authErrorMessage(null, 'Failed')).toBe('Failed');
  });

  it('overrides заменяют текст кода (диалог смены пароля)', () => {
    expect(
      authErrorMessage(apiError('LOGIN_LOCKED', '60'), 'f', {
        LOGIN_LOCKED: 'Too many failed attempts. Try again {wait}.',
      }),
    ).toBe('Too many failed attempts. Try again in 1 min.');
  });

  it('apiErrorCode читает только строковый code', () => {
    expect(apiErrorCode(apiError('RATE_LIMITED'))).toBe('RATE_LIMITED');
    expect(apiErrorCode({ error: { code: 5 } })).toBeUndefined();
    expect(apiErrorCode(undefined)).toBeUndefined();
  });

  it('политика паролей: тексты полей', () => {
    expect(passwordPolicyMessage(apiError('PASSWORD_TOO_COMMON', undefined, 400))).toBe(
      'This password is too common. Choose another one',
    );
    expect(passwordPolicyMessage(apiError('PASSWORD_PERSONAL', undefined, 400))).toBe(
      'Password is based on your name, email or "Gravis". Choose another one',
    );
    expect(passwordPolicyMessage(apiError('RATE_LIMITED'))).toBeNull();
  });
});
