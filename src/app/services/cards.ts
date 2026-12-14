import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { LoadStatus } from './load-status';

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

  // Номер последнего запроса. При быстром переключении категорий ответы могут
  // прийти не в том порядке, в каком ушли, — тогда ответ старой категории
  // перезаписал бы уже показанные карточки новой. Применяем только последний.
  private latestRequestId = 0;

  // Категория, которую сейчас представляет стор. Сервис — корневой синглтон,
  // и мутирующие запросы (POST/PUT/DELETE) переживают уход со страницы: без
  // этой отметки ответ по прошлой категории дописал бы карточку в текущую.
  private storeCategoryId = '';

  loadCards(categoryId: string): void {
    const requestId = ++this.latestRequestId;

    this.status.set('loading');
    // Отметку ставим сразу, а не по приходу ответа: с этого момента стор
    // принадлежит новой категории, и всё «хвостатое» по старой уже невалидно.
    this.storeCategoryId = categoryId;
    // Карточки предыдущей категории убираем сразу: под спиннером им не место,
    // а пустое состояние во время загрузки больше не показывается.
    this.cards.set({});

    this.http.get<Record<string, Card>>(`${API_URL}/${categoryId}`).subscribe({
      next: (data) => {
        if (requestId !== this.latestRequestId) return;
        this.cards.set(data);
        this.status.set('loaded');
      },
      error: () => {
        if (requestId !== this.latestRequestId) return;
        this.cards.set({});
        this.status.set('error');
      },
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

  updateCardInState(categoryId: string, cardId: string, card: Card): void {
    if (!this.ownsStore(categoryId)) return;
    this.cards.update((prev) => ({ ...prev, [cardId]: card }));
  }

  removeCardFromState(categoryId: string, cardId: string): void {
    if (!this.ownsStore(categoryId)) return;
    this.cards.update((prev) => {
      const next = { ...prev };
      delete next[cardId];
      return next;
    });
  }

  // Ответ применяем только если стор всё ещё показывает ту же категорию,
  // к которой относился запрос. Иначе пользователь смотрит на другой список,
  // и правка попала бы не в ту категорию.
  private ownsStore(categoryId: string): boolean {
    return categoryId === this.storeCategoryId;
  }
}
