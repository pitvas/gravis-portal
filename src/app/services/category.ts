import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { EMPTY, Observable, catchError, defer, map, tap } from 'rxjs';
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

  // Холодный Observable: подписывается страница, прежний запрос отменяет её switchMap.
  search(query: string): Observable<never> {
    // q — через params: Angular сам кодирует значение, & + и # не ломают адрес.
    return this.searchState.run(query, () =>
      this.http
        .get<CategoriesData>(API_URL, { params: { q: query } })
        .pipe(map((data) => data.categories)),
    );
  }

  // Синхронный сброс поиска при уходе со страницы (идущий запрос отменяет отписка страницы).
  resetSearch(): void {
    this.searchState.reset();
  }

  // defer: статус «loading» ставится при подписке, а не при вызове метода.
  loadCategories(): Observable<CategoriesData> {
    return defer(() => {
      this.status.set('loading');
      return this.http.get<CategoriesData>(API_URL).pipe(
        tap((data) => {
          this.categories.set(data.categories);
          this.status.set('loaded');
        }),
        catchError(() => {
          // Чистим стор: иначе после ошибки на экране остался бы прошлый список
          // рядом с сообщением о неудачной загрузке.
          this.categories.set({});
          this.status.set('error');
          return EMPTY;
        }),
      );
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
