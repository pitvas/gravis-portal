import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, Subject, defer, map, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { ListPage } from './list-page';
import { CARDS_SORT_KEY, ListSort } from './list-sort';
import { ListRequest, ListState, listParams } from './list-state';

export interface Card {
  title: string;
  definition: string;
  notes: string;
}

export interface CardItem extends Card {
  id: string;
}

// Карточка черновика помощника: заметок может не быть (API подставит пустые).
export type DraftCard = Pick<Card, 'title' | 'definition'> & { notes?: string };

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

  addCard(categoryId: string, card: Card): Observable<{ id: string } & Card> {
    return this.http
      .post<{ id: string } & Card>(`${API_URL}/${categoryId}`, card)
      .pipe(tap((res) => this.changes.next({ kind: 'add', id: res.id, categoryId })));
  }

  // Пачка из черновика помощника: сохраняется целиком или не сохраняется (контракт API).
  // Успех — один changed$ на всю пачку: страница перезапрашивает список один раз.
  addCards(categoryId: string, cards: DraftCard[]): Observable<{ items: CardItem[] }> {
    return this.http
      .post<{ items: CardItem[] }>(`${API_URL}/${categoryId}/batch`, { cards })
      .pipe(
        tap((res) => this.changes.next({ kind: 'add', id: res.items[0]?.id ?? '', categoryId })),
      );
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
}
