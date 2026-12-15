import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { EMPTY, Observable, catchError, defer, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { LoadStatus } from './load-status';
import { omit } from './record';
import { SearchState } from './search-state';

export interface Card {
  title: string;
  definition: string;
  notes: string;
}

const API_URL = `${environment.apiBaseUrl}/api/cards`;

@Injectable({
  providedIn: 'root',
})
export class CardsService {
  private readonly http = inject(HttpClient);

  readonly cards = signal<Record<string, Card>>({});

  private readonly status = signal<LoadStatus>('idle');
  readonly isLoading = computed(() => this.status() === 'loading');
  readonly hasError = computed(() => this.status() === 'error');

  // Категория, которую сейчас представляет стор. Сервис — корневой синглтон,
  // и мутирующие запросы (POST/PUT/DELETE) переживают уход со страницы: без
  // этой отметки ответ по прошлой категории дописал бы карточку в текущую.
  private storeCategoryId = '';

  // Поиск хранится отдельно от полного списка — см. CategoryService. Play и canPlay
  // считаются по `cards`, поэтому от запроса не зависят.
  private readonly searchState = new SearchState<Card>();
  readonly searchQuery = this.searchState.query;
  readonly found = this.searchState.found;
  readonly searchPending = this.searchState.pending;
  readonly isSearching = this.searchState.isSearching;

  readonly shown = computed(() => (this.isSearching() ? this.found() : this.cards()));
  readonly shownLoading = computed(() =>
    this.isSearching() ? this.searchState.loading() : this.isLoading(),
  );
  readonly shownError = computed(() =>
    this.isSearching() ? this.searchState.failed() : this.hasError(),
  );

  // Запрос к чужой категории (стор уже переехал на другую) игнорируем: иначе найденное
  // попало бы не в тот список. Холодный Observable: подписывается страница, прежний запрос
  // отменяет её switchMap (для чужой категории он тоже отменяется: ответ ему уже не нужен).
  search(categoryId: string, query: string): Observable<never> {
    return defer(() => {
      if (!this.ownsStore(categoryId)) return EMPTY;
      return this.searchState.run(query, () =>
        this.http.get<Record<string, Card>>(`${API_URL}/${categoryId}`, { params: { q: query } }),
      );
    });
  }

  // Синхронный сброс поиска при уходе со страницы (идущий запрос отменяет отписка страницы).
  // Чужую категорию не трогаем: стор уже принадлежит другой странице.
  resetSearch(categoryId: string): void {
    if (this.ownsStore(categoryId)) this.searchState.reset();
  }

  // defer: стор переезжает на новую категорию и статус «loading» ставится при подписке.
  loadCards(categoryId: string): Observable<Record<string, Card>> {
    return defer(() => {
      this.status.set('loading');
      // Отметку ставим сразу, а не по приходу ответа: с этого момента стор
      // принадлежит новой категории, и всё «хвостатое» по старой уже невалидно.
      // Повторная загрузка той же категории (Retry) идущий поиск не трогает.
      if (categoryId !== this.storeCategoryId) this.searchState.reset();
      this.storeCategoryId = categoryId;
      // Карточки предыдущей категории убираем сразу: под спиннером им не место,
      // а пустое состояние во время загрузки больше не показывается.
      this.cards.set({});

      return this.http.get<Record<string, Card>>(`${API_URL}/${categoryId}`).pipe(
        tap((data) => {
          this.cards.set(data);
          this.status.set('loaded');
        }),
        catchError(() => {
          this.cards.set({});
          this.status.set('error');
          return EMPTY;
        }),
      );
    });
  }

  addCard(categoryId: string, card: Card): Observable<{ id: string } & Card> {
    return this.http.post<{ id: string } & Card>(`${API_URL}/${categoryId}`, card);
  }

  deleteCard(categoryId: string, cardId: string): Observable<{ success: boolean }> {
    return this.http.delete<{ success: boolean }>(`${API_URL}/${categoryId}/${cardId}`);
  }

  updateCard(categoryId: string, cardId: string, card: Card): Observable<{ id: string } & Card> {
    return this.http.put<{ id: string } & Card>(`${API_URL}/${categoryId}/${cardId}`, card);
  }

  addCardToState(categoryId: string, cardId: string, card: Card): void {
    if (!this.ownsStore(categoryId)) return;
    this.cards.update((prev) => ({ ...prev, [cardId]: card }));
  }

  // Правка при активном запросе: обновляется и найденное, но только запись, которая в нём уже есть.
  updateCardInState(categoryId: string, cardId: string, card: Card): void {
    if (!this.ownsStore(categoryId)) return;
    this.cards.update((prev) => ({ ...prev, [cardId]: card }));
    this.found.update((prev) => (cardId in prev ? { ...prev, [cardId]: card } : prev));
  }

  removeCardFromState(categoryId: string, cardId: string): void {
    if (!this.ownsStore(categoryId)) return;
    this.cards.update((prev) => omit(prev, cardId));
    this.found.update((prev) => omit(prev, cardId));
  }

  // Ответ применяем только если стор всё ещё показывает ту же категорию,
  // к которой относился запрос. Иначе пользователь смотрит на другой список,
  // и правка попала бы не в ту категорию.
  private ownsStore(categoryId: string): boolean {
    return categoryId === this.storeCategoryId;
  }
}
