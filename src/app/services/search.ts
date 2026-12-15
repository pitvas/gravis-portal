import { Injectable, computed, signal } from '@angular/core';

// Где сейчас работает поиск: от этого зависит подпись поля и то, какой список
// фильтруется. null — страница без поиска.
export type SearchScope = 'categories' | 'cards' | null;

// Поиск начинается с двух символов.
export const MIN_QUERY_LENGTH = 2;
export const SHORT_QUERY_MESSAGE = 'Enter at least 2 characters';

// Длина запроса — code points после NFC: `'👍'` один, `'e' + U+0301` тоже один. Длину
// `string.length` (UTF-16) не берём: эмодзи считался бы за два и проходил порог.
function queryLength(trimmed: string): number {
  return [...trimmed.normalize('NFC')].length;
}

// Единственное правило «что искать», общее для набора, Enter и Search: запрос после trim или
// пустая строка (полный список), если символов меньше двух. SearchField берёт его же, чтобы
// сравнивать черновик с применённым запросом той же мерой.
export function effectiveQuery(raw: string): string {
  const trimmed = raw.trim();
  return queryLength(trimmed) < MIN_QUERY_LENGTH ? '' : trimmed;
}

// Ровно «слишком короткий» запрос: пустое поле и одни пробелы сюда не входят, это «показать всё».
export function isTooShortQuery(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed !== '' && queryLength(trimmed) < MIN_QUERY_LENGTH;
}

// Применённый запрос поиска. Живёт только в памяти: в адрес он не попадает, и переход на
// другую страницу (в том числе в другую категорию) его сбрасывает. Сами запросы к API
// делают CategoryService и CardsService, а страница передаёт им запрос.
@Injectable({
  providedIn: 'root',
})
export class SearchService {
  // Применённый запрос, уже после trim. Пустая строка — поиск не активен.
  readonly query = signal('');
  readonly scope = signal<SearchScope>(null);

  // Счётчик входов на страницу. Поле поиска по нему отменяет отложенный debounce и
  // сбрасывает черновик: введённое на /category не должно примениться на
  // /category/:id/cards, а при смене :id область не меняется и по scope это не поймать.
  readonly epoch = signal(0);

  readonly label = computed(() =>
    this.scope() === 'cards' ? 'Search cards' : 'Search categories',
  );

  // Страница вошла в область: запрос сбрасывается.
  enter(scope: SearchScope): void {
    this.scope.set(scope);
    this.query.set('');
    this.epoch.update((n) => n + 1);
  }

  apply(raw: string): void {
    // Правило здесь, а не в поле: односимвольный запрос не должен появиться ни одним путём.
    this.query.set(effectiveQuery(raw));
  }

  clear(): void {
    this.query.set('');
  }
}
