import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { LoadStatus } from './load-status';
import { omit } from './record';
import { SearchState } from './search-state';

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

  // Поиск хранится отдельно от полного списка: Play/доступность Add считаются по полному, а
  // ответ поиска не должен его перезаписывать (и наоборот). Логика — в SearchState.
  private readonly searchState = new SearchState<{ name: string }>();
  readonly searchQuery = this.searchState.query;
  readonly found = this.searchState.found;
  readonly searchPending = this.searchState.pending;
  readonly isSearching = this.searchState.isSearching;

  // То, что показывает страница: при зафиксированном запросе — найденное, иначе полный список.
  readonly shown = computed(() => (this.isSearching() ? this.found() : this.categories()));
  readonly shownLoading = computed(() =>
    this.isSearching() ? this.searchState.loading() : this.isLoading(),
  );
  readonly shownError = computed(() =>
    this.isSearching() ? this.searchState.failed() : this.hasError(),
  );

  search(query: string): void {
    // q — через params: Angular сам кодирует значение, & + и # не ломают адрес.
    this.searchState.run(query, () =>
      this.http
        .get<CategoriesData>(API_URL, { params: { q: query } })
        .pipe(map((data) => data.categories)),
    );
  }

  // Повторяет упавший запрос. Если новый уже в пути (плашка прежней ошибки держится до его
  // ответа), повторять нечего: иначе в поле остался бы один запрос, а в списке — другой.
  retrySearch(): void {
    if (this.searchPending()) return;
    this.search(this.searchQuery());
  }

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
    this.categories.update((prev) => omit(prev, id));
    this.found.update((prev) => omit(prev, id));
  }

  updateCategory(id: string, name: string): Observable<{ id: string; name: string }> {
    return this.http.put<{ id: string; name: string }>(`${API_URL}/${id}`, { name });
  }

  // Правка при активном запросе: запись обновляется и в найденном, но только если она
  // там уже есть (если больше не подходит под запрос — остаётся до новой выдачи).
  updateCategoryInState(id: string, name: string): void {
    this.categories.update((prev) => ({
      ...prev,
      [id]: { name },
    }));
    this.found.update((prev) => (id in prev ? { ...prev, [id]: { name } } : prev));
  }
}
