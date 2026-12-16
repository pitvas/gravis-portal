import type { AssistantDraft } from './assistant-model';

// Тексты чата, которые собираются из данных: заголовок черновика, итог сохранения, срок лимита.
// Дословные строки — в docs/specs/assistant.md, «Тексты».

// Сколько строк черновика видно, пока список не раскрыт.
export const DRAFT_VISIBLE_ROWS = 10;

function cards(count: number): string {
  return count === 1 ? '1 card' : `${count} cards`;
}

/** `10 cards for "Kitchen"`, `10 cards for new category "Kitchen"`, `1 card for …`, `No cards left`. */
export function draftTitle(draft: AssistantDraft): string {
  const count = draft.count();
  if (count === 0) return 'No cards left';
  const { target } = draft;
  return target.kind === 'existing'
    ? `${cards(count)} for "${target.categoryName}"`
    : `${cards(count)} for new category "${target.categoryName}"`;
}

/** `10 cards added to Kitchen`, `1 card added to Kitchen`. */
export function savedText(count: number, categoryName: string): string {
  return `${cards(count)} added to ${categoryName}`;
}

/** Подпись кнопки «Create»: `Create 10 cards`, `Create 1 card`. */
export function createLabel(count: number): string {
  return `Create ${cards(count)}`;
}

/** Подпись «Retry» черновика с ошибкой сохранения: `Retry creating 10 cards`, `Retry creating 1 card`. */
export function retryCreateLabel(count: number): string {
  return `Retry creating ${cards(count)}`;
}

/**
 * Когда повторить после дневного лимита. До часа включительно — минуты, дальше часы, всё вверх,
 * минимум 1; без срока (нет заголовка или он не число) — «завтра».
 */
export function retryAfterText(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return 'Try again tomorrow.';
  if (seconds <= 3600) return `Try again in ${Math.max(1, Math.ceil(seconds / 60))} min.`;
  return `Try again in ${Math.ceil(seconds / 3600)} h.`;
}

/** Текст из поля не длиннее max: лишнее отрезается, а оборванная пара суррогатов уходит целиком. */
export function clampMessage(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}
