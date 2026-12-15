import { Injectable, computed, signal } from '@angular/core';

// Где сейчас работает поиск: от этого зависит подпись поля и то, какой список
// фильтруется. null — страница без поиска.
export type SearchScope = 'categories' | 'cards' | null;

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
    this.query.set(raw.trim());
  }

  clear(): void {
    this.query.set('');
  }
}
