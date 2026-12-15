import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { EMPTY, Observable, Subject, catchError, defer, map, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { ListPage } from './list-page';
import { CARDS_SORT_KEY, ListSort } from './list-sort';
import { ListRequest, ListState, listParams } from './list-state';
import { LoadStatus } from './load-status';
import { omit } from './record';
import { SearchState } from './search-state';

export interface Card {
  title: string;
  definition: string;
  notes: string;
}

export interface CardItem extends Card {
  id: string;
}

// totalAll — сколько карточек в категории всего, без учёта запроса: по нему считается Play.
export interface CardsPage extends ListPage<CardItem> {
  totalAll: number;
}

// Успешная запись: по ней страница перезапрашивает список (docs/specs/lists.md).
export interface CardChange {
  kind: 'add' | 'edit' | 'delete';
  id: string;
  categoryId: string;
}

const API_URL = `${environment.apiBaseUrl}/api/cards`;

@Injectable({
  providedIn: 'root',
})
export class CardsService {
  private readonly http = inject(HttpClient);

  // Список со страницами: то, что на экране (полный или найденный), и запрос в пути.
  readonly list = new ListState<CardItem>();
  // Порядок общий для карточек всех категорий.
  readonly sort = new ListSort(CARDS_SORT_KEY);

  private readonly totalAllSignal = signal<number | null>(null);
  // Число карточек категории из последнего ответа; null — ответа ещё не было.
  readonly totalAll = this.totalAllSignal.asReadonly();
  // Категория, которой принадлежит list; смена обнуляет список и totalAll, повтор — нет.
  private listCategoryId = '';

  // Поток живёт в сервисе, а не в странице: запись, чей ответ пришёл после ухода со страницы
  // и возврата на неё, тоже должна вызвать перезагрузку. Страница сверяет categoryId.
  private readonly changes = new Subject<CardChange>();
  readonly changed$: Observable<CardChange> = this.changes.asObservable();

  // Холодный Observable: подписывается страница, прежний запрос отменяет её switchMap.
  loadPage(categoryId: string, request: ListRequest): Observable<CardsPage> {
    return defer(() => {
      if (categoryId !== this.listCategoryId) {
        this.list.reset();
        this.totalAllSignal.set(null);
        this.listCategoryId = categoryId;
      }
      return this.list
        .run(request, () =>
          this.http.get<CardsPage>(`${API_URL}/${categoryId}`, { params: listParams(request) }),
        )
        .pipe(tap((page) => this.totalAllSignal.set(page.totalAll)));
    });
  }

  // Все карточки категории для окна игры: ничего не хранит, ошибку отдаёт наружу (её показывает окно).
  loadAllCards(categoryId: string): Observable<Card[]> {
    return this.http
      .get<Record<string, Card>>(`${API_URL}/${categoryId}`)
      .pipe(map((data) => Object.values(data)));
  }

  // Уход со страницы: список и totalAll обнуляются (идущий запрос отменяет отписка страницы).
  resetList(): void {
    this.list.reset();
    this.totalAllSignal.set(null);
    this.listCategoryId = '';
  }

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
    return this.http
      .post<{ id: string } & Card>(`${API_URL}/${categoryId}`, card)
      .pipe(tap((res) => this.changes.next({ kind: 'add', id: res.id, categoryId })));
  }

  deleteCard(categoryId: string, cardId: string): Observable<{ success: boolean }> {
    return this.http
      .delete<{ success: boolean }>(`${API_URL}/${categoryId}/${cardId}`)
      .pipe(tap(() => this.changes.next({ kind: 'delete', id: cardId, categoryId })));
  }

  updateCard(categoryId: string, cardId: string, card: Card): Observable<{ id: string } & Card> {
    return this.http
      .put<{ id: string } & Card>(`${API_URL}/${categoryId}/${cardId}`, card)
      .pipe(tap(() => this.changes.next({ kind: 'edit', id: cardId, categoryId })));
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
