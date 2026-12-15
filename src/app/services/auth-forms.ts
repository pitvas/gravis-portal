import { AbstractControl, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { ErrorStateMatcher } from '@angular/material/core';

// Общие правила форм auth: шаги регистрации и сброса, а позже диалог смены пароля.

export const EMAIL_PATTERN = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

// Имя из одних пробелов API после trim отклонит, поэтому «обязательно» считаем так же.
// Ошибка называется required: тот же текст «… is required», что и у пустого поля.
export function notBlank(control: AbstractControl): ValidationErrors | null {
  const value = control.value;
  return typeof value === 'string' && value.trim() !== '' ? null : { required: true };
}

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

// Длина пароля как в API: code points после NFC. `'👍'.length === 2`, а символ один; без
// нормализации «é» из двух code points посчиталось бы за два, а API увидит один.
export function passwordLength(value: string): number {
  return Array.from(value.normalize('NFC')).length;
}

// Пустое значение пропускает: за него отвечает Validators.required (разные тексты ошибок).
export function passwordLengthValidator(control: AbstractControl): ValidationErrors | null {
  const value = control.value;
  if (typeof value !== 'string' || value === '') return null;
  const length = passwordLength(value);
  if (length < PASSWORD_MIN) return { passwordTooShort: true };
  if (length > PASSWORD_MAX) return { passwordTooLong: true };
  return null;
}

export const newPasswordValidators: ValidatorFn[] = [Validators.required, passwordLengthValidator];

export function passwordsMatch(control: AbstractControl): ValidationErrors | null {
  const password = control.get('password')?.value;
  const confirm = control.get('confirmPassword')?.value;
  if (password && confirm && password !== confirm) {
    return { passwordsMismatch: true };
  }
  return null;
}

// Валидатор passwordsMatch висит на группе, а mat-form-field показывает ошибку только
// когда невалиден сам контрол. Матчер на confirmPassword учитывает и ошибку группы:
// тогда поле получает aria-invalid и видимый mat-error. Выбран вместо валидатора на
// контроле: не нужно пересчитывать confirmPassword при каждом изменении password.
export const confirmPasswordMatcher: ErrorStateMatcher = {
  isErrorState: (control, form) => {
    const shown = !!(control?.touched || form?.submitted);
    return shown && !!(control?.invalid || control?.parent?.hasError('passwordsMismatch'));
  },
};
