import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, Subject, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { ListPage } from './list-page';
import { CATEGORIES_SORT_KEY, ListSort } from './list-sort';
import { ListRequest, ListState, listParams } from './list-state';

const API_URL = `${environment.apiBaseUrl}/api/categories`;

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

  // Записи возвращают Observable, а не подписываются внутри: иначе упавший POST
  // проглатывался молча и пользователь считал категорию созданной.
  addCategory(name: string): Observable<{ id: string; name: string }> {
    return this.http
      .post<{ id: string; name: string }>(API_URL, { name })
      .pipe(tap((res) => this.changes.next({ kind: 'add', id: res.id })));
  }

  deleteCategory(id: string): Observable<{ success: boolean }> {
    return this.http
      .delete<{ success: boolean }>(`${API_URL}/${id}`)
      .pipe(tap(() => this.changes.next({ kind: 'delete', id })));
  }

  updateCategory(id: string, name: string): Observable<{ id: string; name: string }> {
    return this.http
      .put<{ id: string; name: string }>(`${API_URL}/${id}`, { name })
      .pipe(tap(() => this.changes.next({ kind: 'edit', id })));
  }
}
