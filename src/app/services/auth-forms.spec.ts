import { FormControl } from '@angular/forms';
import { notBlank, passwordLength, passwordLengthValidator } from './auth-forms';

const check = (value: string) => passwordLengthValidator(new FormControl(value));

describe('длина пароля как в API: code points после NFC', () => {
  it('эмодзи — один символ, хотя length === 2', () => {
    expect('👍'.length).toBe(2);
    expect(passwordLength('👍')).toBe(1);
  });

  it('8 эмодзи — ровно минимум, 7 — меньше', () => {
    expect(check('👍'.repeat(8))).toBeNull();
    expect(check('👍'.repeat(7))).toEqual({ passwordTooShort: true });
  });

  it('128 эмодзи проходят (в UTF-16 это 256), 129 — нет', () => {
    expect(check('👍'.repeat(128))).toBeNull();
    expect(check('👍'.repeat(129))).toEqual({ passwordTooLong: true });
  });

  it('NFC: «é» из двух code points считается за один', () => {
    const decomposed = 'é'; // e + combining acute
    expect(decomposed.length).toBe(2);
    expect(passwordLength(decomposed)).toBe(1);
    expect(check(decomposed.repeat(8))).toBeNull();
    expect(check(decomposed.repeat(7))).toEqual({ passwordTooShort: true });
  });

  it('границы ASCII: 7 — мало, 8 и 128 — можно, 129 — много', () => {
    expect(check('a'.repeat(7))).toEqual({ passwordTooShort: true });
    expect(check('a'.repeat(8))).toBeNull();
    expect(check('a'.repeat(128))).toBeNull();
    expect(check('a'.repeat(129))).toEqual({ passwordTooLong: true });
  });

  it('пустое значение оставлено за required', () => {
    expect(check('')).toBeNull();
  });
});

describe('notBlank', () => {
  it.each(['', '   ', '\t\n'])('«%s» -> required', (v) => {
    expect(notBlank(new FormControl(v))).toEqual({ required: true });
  });
  it('обычное значение проходит', () => {
    expect(notBlank(new FormControl(' Ann '))).toBeNull();
  });
});
