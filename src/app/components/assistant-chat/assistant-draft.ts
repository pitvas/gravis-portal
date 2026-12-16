import { DraftCard } from '../../services/cards';

// Пределы совпадают с проверкой пачки на стороне API: черновик, который портал показал,
// не должен упасть на сохранении из-за длины.
export const DRAFT_LIMITS = {
  cards: 30,
  title: 100,
  definition: 500,
  notes: 500,
  categoryName: 100,
} as const;

function asText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

// Обрезка по длине в code units, как считает API, но без разрезанной суррогатной пары:
// «половина» эмодзи в конце превратилась бы в мусорный символ.
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  let end = max;
  const last = text.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return text.slice(0, end).trimEnd();
}

// Модель присылает произвольные строки: приводим их к тому, что примет API.
// Негодные карточки выбрасываем, а не правим: подставленное нами слово пользователь не просил.
export function normalizeCards(raw: unknown): DraftCard[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const cards: DraftCard[] = [];
  for (const item of raw) {
    if (cards.length >= DRAFT_LIMITS.cards) break;
    const entry = (typeof item === 'object' && item !== null ? item : {}) as Record<
      string,
      unknown
    >;
    const title = asText(entry['title']);
    const definition = clip(asText(entry['definition']), DRAFT_LIMITS.definition);
    if (!title || title.length > DRAFT_LIMITS.title || !definition) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const notes = clip(asText(entry['notes']), DRAFT_LIMITS.notes);
    cards.push(notes ? { title, definition, notes } : { title, definition });
  }
  return cards;
}

export function normalizeCategoryName(raw: unknown): string {
  return clip(asText(raw), DRAFT_LIMITS.categoryName);
}
