import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { LoadStatus } from './load-status';

const API_URL = `${environment.apiBaseUrl}/api/categories`;

export interface CategoriesData {
  categories: Record<string, { name: string }>;
}

@Injectable({
  providedIn: 'root',
})
export class CategoryService {
  private readonly http = inject(HttpClient);

  readonly categories = signal<Record<string, { name: string }>>({});

  private readonly status = signal<LoadStatus>('idle');
  readonly isLoading = computed(() => this.status() === 'loading');
  readonly hasError = computed(() => this.status() === 'error');

  // Номер последнего запроса — та же защита, что и в CardsService. Сервис живёт
  // в корневом инжекторе, запрос переживает уничтожение компонента, поэтому
  // повторные заходы на /category (Back/Forward, Retry) оставляют «хвосты».
  // Без проверки поздно упавший старый запрос затёр бы уже показанный список
  // и вывел бы ложный экран ошибки.
  private latestRequestId = 0;

  loadCategories(): void {
    const requestId = ++this.latestRequestId;

    this.status.set('loading');
    this.http.get<CategoriesData>(API_URL).subscribe({
      next: (data) => {
        if (requestId !== this.latestRequestId) return;
        this.categories.set(data.categories);
        this.status.set('loaded');
      },
      error: () => {
        if (requestId !== this.latestRequestId) return;
        // Чистим стор: иначе после ошибки на экране остался бы прошлый список
        // рядом с сообщением о неудачной загрузке.
        this.categories.set({});
        this.status.set('error');
      },
    });
  }

  // Возвращаем Observable, а не подписываемся внутри: иначе упавший POST
  // проглатывался молча и пользователь считал категорию созданной.
  // Так же устроены updateCategory/deleteCategory.
  addCategory(name: string): Observable<{ id: string; name: string }> {
    return this.http.post<{ id: string; name: string }>(API_URL, { name });
  }

  addCategoryToState(id: string, name: string): void {
    this.categories.update((prev) => ({
      ...prev,
      [id]: { name },
    }));
  }

  deleteCategory(id: string): Observable<{ success: boolean }> {
    return this.http.delete<{ success: boolean }>(`${API_URL}/${id}`);
  }

  removeCategoryFromState(id: string): void {
    this.categories.update((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  updateCategory(id: string, name: string): Observable<{ id: string; name: string }> {
    return this.http.put<{ id: string; name: string }>(`${API_URL}/${id}`, { name });
  }

  updateCategoryInState(id: string, name: string): void {
    this.categories.update((prev) => ({
      ...prev,
      [id]: { name },
    }));
  }
}
