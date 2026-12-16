// Демо-аккаунт без регистрации (docs/specs/demo.md): тексты и коды, общие для страницы входа,
// шапки, диалогов и помощника. Файл без зависимостей от Material и hashbrown: его читают
// Header и страница входа, и тяжёлые чанки через него в них не попадут.

import { apiErrorCode } from './auth-errors';

export const DEMO_NOTE = 'No sign-up needed. The demo is deleted after 24 hours.';
export const DEMO_BUSY_TEXT = 'Too many demos right now. Try again later or create an account.';
// Запасной текст: DEMO_UNAVAILABLE, сеть, 5xx и любая другая ошибка создания.
export const DEMO_UNAVAILABLE_TEXT =
  'The demo is unavailable right now. Try again later or create an account.';
export const DEMO_ENDED_TEXT = 'Your demo has ended. Start a new one or create an account.';

// Один текст на диалоги категории и карточки и на черновик помощника.
export const DEMO_FULL_TEXT = 'This demo is full. Create an account to add more.';
export const ASSISTANT_DEMO_LIMIT_TEXT =
  'The assistant has reached its demo limit. Create an account to keep chatting.';

export function isDemoFull(err: unknown): boolean {
  return apiErrorCode(err) === 'DEMO_FULL';
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

// «Deleted in …» для меню аватара. Округляем вниз, чтобы не обещать лишнего: от часа — целые
// часы, меньше часа — минуты, меньше минуты (и уже прошедший срок) — «1 minute».
export function demoDeletedIn(expiresAt: string, now: number): string {
  const left = Date.parse(expiresAt) - now;
  if (Number.isFinite(left) && left >= HOUR_MS) {
    const hours = Math.floor(left / HOUR_MS);
    return `Deleted in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  }
  const minutes = Number.isFinite(left) ? Math.max(1, Math.floor(left / MINUTE_MS)) : 1;
  return `Deleted in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}
