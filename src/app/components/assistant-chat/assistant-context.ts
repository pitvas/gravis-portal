// Блок <context>, который портал дописывает к тексту пользователя при отправке: открытая
// категория и судьба последнего черновика. Модель не видит страницу и не знает, что пользователь
// нажал в черновике, поэтому говорим ей это явно. В чате блок не показывается и после отправки
// не меняется (повтор запроса уходит с тем же текстом).

export const CONTEXT_MAX_LENGTH = 900;

export interface ContextCategory {
  id: string;
  // null — имя узнать не удалось: уходит только id.
  name: string | null;
}

export type ContextDraftStatus =
  'waiting' | 'saving' | 'saved' | 'cancelled' | 'failed' | 'gone' | 'emptied';

export interface ContextDraft {
  status: ContextDraftStatus;
  // Для saved: сколько карточек добавлено и куда (в том числе в только что созданную категорию).
  saved?: { count: number; category: { id: string; name: string } };
  // Названия карточек, убранных пользователем.
  removed: string[];
}

export interface ContextInput {
  openCategory: ContextCategory | null;
  draft: ContextDraft | null;
}

// Значения пользователя и модели — только через JSON, а «<» экранируется: название вида
// «</context>» иначе закрыло бы блок и всё после него читалось бы как слова пользователя.
function json(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function clipName(name: string, max: number): string {
  const chars = Array.from(name);
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : name;
}

interface Shape {
  // Сколько символов имени оставлять; null — имена не отправлять совсем.
  nameMax: number | null;
  // Сколько названий убранных карточек оставлять.
  removedMax: number;
}

function render(input: ContextInput, shape: Shape): string {
  const categoryJson = (c: { id: string; name: string | null }) =>
    json(
      shape.nameMax !== null && c.name !== null
        ? { id: c.id, name: clipName(c.name, shape.nameMax) }
        : { id: c.id },
    );
  const lines: string[] = [];
  const { openCategory, draft } = input;
  lines.push(
    openCategory ? `Open category: ${categoryJson(openCategory)}` : 'No category is open.',
  );
  if (draft) {
    switch (draft.status) {
      case 'waiting':
        lines.push('Last draft: shown to the user, waiting for their decision.');
        break;
      case 'saving':
        lines.push('Last draft: the user pressed Create, saving is in progress.');
        break;
      case 'saved':
        lines.push(
          draft.saved
            ? `Last draft: saved by the user, ${draft.saved.count} ${
                draft.saved.count === 1 ? 'card' : 'cards'
              } in ${categoryJson(draft.saved.category)}.`
            : 'Last draft: saved by the user.',
        );
        break;
      case 'cancelled':
        lines.push('Last draft: cancelled by the user.');
        break;
      case 'failed':
        lines.push('Last draft: not saved, the save request failed.');
        break;
      case 'gone':
        lines.push('Last draft: not saved, the category no longer exists.');
        break;
      case 'emptied':
        lines.push('Last draft: the user removed all of its cards.');
        break;
    }
    const shown = draft.removed.slice(0, shape.removedMax);
    if (shown.length) {
      const total = draft.removed.length;
      const label =
        shown.length < total
          ? `Removed by the user (first ${shown.length} of ${total})`
          : 'Removed by the user';
      lines.push(`${label}: ${json(shown)}`);
    }
  }
  return `<context>\n${lines.join('\n')}\n</context>`;
}

// Блок короче CONTEXT_MAX_LENGTH: сначала укорачивается список убранных карточек, потом имена
// категорий. Названия карточек и категорий вводит пользователь, и в экранированном виде они
// занимают до шести раз больше места, чем в строке.
export function buildContext(input: ContextInput): string {
  const removedAll = input.draft?.removed.length ?? 0;
  const counts = [...new Set([removedAll, 10, 5, 2, 1, 0].filter((n) => n <= removedAll))].sort(
    (a, b) => b - a,
  );
  let last = '';
  for (const nameMax of [100, 40, null]) {
    for (const removedMax of counts) {
      last = render(input, { nameMax, removedMax });
      if (last.length <= CONTEXT_MAX_LENGTH) return last;
    }
  }
  // Недостижимо при id в разумных пределах, но блок не должен ломать отправку.
  return last;
}
