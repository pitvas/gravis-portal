// Кнопка действия при невалидной форме aria-disabled, но кликабельна, а Enter
// отправляет форму: без обратной связи пользователь не поймёт, что не так.
// Фокусируем первое невалидное поле внутри самой формы (не по всему документу).
export function focusFirstInvalid(form: HTMLElement | undefined): void {
  form
    ?.querySelector<HTMLElement>('input.ng-invalid, select.ng-invalid, textarea.ng-invalid')
    ?.focus();
}
