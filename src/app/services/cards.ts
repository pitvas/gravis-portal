import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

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
  private http = inject(HttpClient);

  cards = signal<Record<string, Card>>({});

  loadCards(categoryId: string): void {
    this.http.get<Record<string, Card>>(`${API_URL}/${categoryId}`).subscribe((data) => {
      this.cards.set(data);
    });
  }

  addCard(categoryId: string, card: Card): void {
    this.http.post<{ id: string } & Card>(`${API_URL}/${categoryId}`, card).subscribe((res) => {
      this.cards.update((prev) => ({
        ...prev,
        [res.id]: { title: res.title, definition: res.definition, notes: res.notes },
      }));
    });
  }

  deleteCard(categoryId: string, cardId: string): Observable<{ success: boolean }> {
    return this.http.delete<{ success: boolean }>(`${API_URL}/${categoryId}/${cardId}`);
  }

  removeCardFromState(cardId: string): void {
    this.cards.update((prev) => {
      const next = { ...prev };
      delete next[cardId];
      return next;
    });
  }

  updateCard(categoryId: string, cardId: string, card: Card): Observable<{ id: string } & Card> {
    return this.http.put<{ id: string } & Card>(`${API_URL}/${categoryId}/${cardId}`, card);
  }

  updateCardInState(cardId: string, card: Card): void {
    this.cards.update((prev) => ({
      ...prev,
      [cardId]: card,
    }));
  }
}
