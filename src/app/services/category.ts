import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { EMPTY, Observable, Subject, catchError, defer, map, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { ListPage } from './list-page';
import { CATEGORIES_SORT_KEY, ListSort } from './list-sort';
import { ListRequest, ListState, listParams } from './list-state';
import { LoadStatus } from './load-status';
import { omit } from './record';
import { SearchState } from './search-state';

const API_URL = `${environment.apiBaseUrl}/api/categories`;

export interface CategoriesData {
  categories: Record<string, { name: string }>;
}

export interface CategoryItem {
  id: string;
  name: string;
}

// Успешная запись: по ней страница перезапрашивает список (docs/specs/lists.md).
export interface CategoryChange {
  kind: 'add' | 'edit' | 'delete';
  id: string;
}

@Injectable({
  providedIn: 'root',
})
export class CategoryService {
  private readonly http = inject(HttpClient);

  // Список со страницами: то, что на экране (полный или найденный), и запрос в пути.
  readonly list = new ListState<CategoryItem>();
  readonly sort = new ListSort(CATEGORIES_SORT_KEY);

  // Поток живёт в сервисе, а не в странице: запись, чей ответ пришёл после ухода со страницы
  // и возврата на неё, тоже должна вызвать перезагрузку.
  private readonly changes = new Subject<CategoryChange>();
  readonly changed$: Observable<CategoryChange> = this.changes.asObservable();

  // Холодный Observable: подписывается страница, прежний запрос отменяет её switchMap.
  loadPage(request: ListRequest): Observable<ListPage<CategoryItem>> {
    return this.list.run(request, () =>
      this.http.get<ListPage<CategoryItem>>(API_URL, { params: listParams(request) }),
    );
  }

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
    return this.http
      .post<{ id: string; name: string }>(API_URL, { name })
      .pipe(tap((res) => this.changes.next({ kind: 'add', id: res.id })));
  }

  addCategoryToState(id: string, name: string): void {
    this.categories.update((prev) => ({
      ...prev,
      [id]: { name },
    }));
  }

  deleteCategory(id: string): Observable<{ success: boolean }> {
    return this.http
      .delete<{ success: boolean }>(`${API_URL}/${id}`)
      .pipe(tap(() => this.changes.next({ kind: 'delete', id })));
  }

  removeCategoryFromState(id: string): void {
    this.categories.update((prev) => omit(prev, id));
    this.found.update((prev) => omit(prev, id));
  }

  updateCategory(id: string, name: string): Observable<{ id: string; name: string }> {
    return this.http
      .put<{ id: string; name: string }>(`${API_URL}/${id}`, { name })
      .pipe(tap(() => this.changes.next({ kind: 'edit', id })));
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
