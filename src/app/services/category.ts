import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

const API_URL = `${environment.apiBaseUrl}/api/categories`;

export interface CategoriesData {
  categories: Record<string, { name: string }>;
}

@Injectable({
  providedIn: 'root',
})
export class CategoryService {
  private http = inject(HttpClient);

  categories = signal<Record<string, { name: string }>>({});

  loadCategories(): void {
    this.http.get<CategoriesData>(API_URL).subscribe((data) => {
      this.categories.set(data.categories);
    });
  }

  addCategory(name: string): void {
    this.http.post<{ id: string; name: string }>(API_URL, { name }).subscribe((res) => {
      this.categories.update((prev) => ({
        ...prev,
        [res.id]: { name: res.name },
      }));
    });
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
