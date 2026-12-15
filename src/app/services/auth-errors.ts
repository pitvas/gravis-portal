// Тексты ошибок auth по машинному полю `code` из тела ответа API (docs/specs/auth.md,
// «Тексты ошибок»). Одна таблица на все экраны: диалог смены пароля (P3) добавит сюда
// свои коды и переопределения через `overrides`, а не заведёт вторую таблицу.

// Контракт: 429 несут `Retry-After` в секундах; ждать нужно N = max(1, ceil(сек / 60)) минут.
export function retryAfterSeconds(err: unknown): number | null {
  const raw = (err as { headers?: { get?(name: string): string | null } } | null)?.headers?.get?.(
    'Retry-After',
  );
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

export function retryMinutes(seconds: number): number {
  return Math.max(1, Math.ceil(seconds / 60));
}

export function apiErrorCode(err: unknown): string | undefined {
  const code = (err as { error?: { code?: unknown } } | null)?.error?.code;
  return typeof code === 'string' ? code : undefined;
}

// `{wait}` — «in N min» или, если заголовка нет (его могли срезать на пути), «later»:
// лучше честное «позже», чем «in NaN min».
const MESSAGES: Record<string, string> = {
  LOGIN_LOCKED: 'Too many failed attempts. Try again {wait} or reset your password.',
  PASSWORD_DISABLED:
    'Sign-in is disabled after too many failed attempts. Reset your password to continue.',
  RATE_LIMITED: 'Too many requests. Try again {wait}.',
  CODE_HOURLY_LIMIT: 'Too many codes requested for this email. Try again {wait}.',
};

// Ошибки, которые относятся к полю нового пароля (mat-error, а не область формы).
const PASSWORD_POLICY_MESSAGES: Record<string, string> = {
  PASSWORD_TOO_COMMON: 'This password is too common. Choose another one',
  PASSWORD_PERSONAL: 'Password is based on your name, email or "Gravis". Choose another one',
};

function fill(template: string, err: unknown): string {
  const seconds = retryAfterSeconds(err);
  const wait = seconds === null ? 'later' : `in ${retryMinutes(seconds)} min`;
  return template.replace('{wait}', wait);
}

// Текст для области ошибки формы. Код вне таблицы (и сеть, и 500) — запасной текст шага.
export function authErrorMessage(
  err: unknown,
  fallback: string,
  overrides: Readonly<Record<string, string>> = {},
): string {
  const code = apiErrorCode(err);
  const template = code ? (overrides[code] ?? MESSAGES[code]) : undefined;
  return template ? fill(template, err) : fallback;
}

// Причина отказа политики паролей или null, если ошибка другая.
export function passwordPolicyMessage(err: unknown): string | null {
  const code = apiErrorCode(err);
  return (code && PASSWORD_POLICY_MESSAGES[code]) || null;
}
