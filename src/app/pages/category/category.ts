import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  viewChild,
  viewChildren,
} from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { EMPTY, catchError, concatMap, filter, tap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AddCategoryDialog,
  AddCategoryDialogData,
} from '../../components/add-category-dialog/add-category-dialog';
import { ConfirmDialog, confirmDialogConfig } from '../../components/confirm-dialog/confirm-dialog';
import { Pager } from '../../components/pager/pager';
import { SortBar } from '../../components/sort-bar/sort-bar';
import { CategoryItem, CategoryService } from '../../services/category';
import { ListPage } from '../../services/list-page';
import { NotifyService } from '../../services/notify';
import { SearchService } from '../../services/search';
import { ListPageController } from '../list-page-controller';

const PAGE_TITLE = 'Categories';

@Component({
  selector: 'app-category',
  imports: [MatIconModule, MatButtonModule, MatProgressSpinnerModule, RouterLink, SortBar, Pager],
  templateUrl: './category.html',
  styleUrl: './category.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Category {
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly categoryService = inject(CategoryService);
  readonly search = inject(SearchService);

  private readonly rowLinks = viewChildren('rowLink', { read: ElementRef<HTMLElement> });
  private readonly editButtons = viewChildren('editButton', { read: ElementRef<HTMLElement> });
  private readonly addButton = viewChild<ElementRef<HTMLElement>>('addButton');
  private readonly results = viewChild<ElementRef<HTMLElement>>('results');

  readonly pageTitle = PAGE_TITLE;
  readonly state = this.categoryService.list;
  readonly sort = this.categoryService.sort;

  // Цель запроса, адрес, повтор, перезапрос после операций, фокус и live-регион — общие со
  // страницей карточек (list-page-controller.ts).
  readonly list = new ListPageController<CategoryItem, ListPage<CategoryItem>>({
    scope: 'categories',
    noun: { one: 'category', many: 'categories' },
    state: this.categoryService.list,
    sort: this.categoryService.sort,
    load: (_id, request) => this.categoryService.loadPage(request),
    changed$: this.categoryService.changed$,
    reset: () => this.categoryService.list.reset(),
    elements: {
      results: () => this.results()?.nativeElement,
      add: () => this.addButton()?.nativeElement,
      rows: () => this.rowLinks().map((link) => link.nativeElement),
      edit: (id) =>
        this.editButtons()
          .map((button) => button.nativeElement)
          .find((button) => button.dataset['id'] === id),
    },
  });

  onAddCategory(): void {
    // Запись выполняет сам диалог (save): он закрывается только после успеха, а при
    // ошибке остаётся открытым с введённым именем и показывает inline-ошибку. Snackbar
    // показывает tap и после ухода со страницы; список перезапрашивает changed$ сервиса.
    // Конвейер в диалоге отписывается от триггера до отправки, но не от запроса:
    // отписка от HttpClient обрывает его (xhr.abort), а запись должна доехать.
    const data: AddCategoryDialogData = {
      save: (name) =>
        this.categoryService
          .addCategory(name)
          .pipe(tap(() => this.notify.success('Category added successfully'))),
    };
    this.dialog.open(AddCategoryDialog, { width: '90vw', maxWidth: '400px', data });
  }

  onEditCategory(id: string, name: string): void {
    // Запись не привязываем к времени жизни вида — см. onAddCategory.
    const data: AddCategoryDialogData = {
      name,
      save: (newName) =>
        this.categoryService
          .updateCategory(id, newName)
          .pipe(tap(() => this.notify.success('Category updated successfully'))),
    };
    this.dialog.open(AddCategoryDialog, { width: '90vw', maxWidth: '400px', data });
  }

  onDeleteCategory(id: string, name: string): void {
    this.dialog
      .open(
        ConfirmDialog,
        confirmDialogConfig({
          title: 'Delete Category',
          message: `Are you sure you want to delete "${name}"? All cards in this category will also be deleted.`,
        }),
      )
      .afterClosed()
      .pipe(
        filter((confirmed: boolean) => confirmed),
        // ДО concatMap: уход со страницы гасит ожидание подтверждения, но уже отправленный
        // DELETE доезжает (отписка обрывает xhr, а сервер мог его применить).
        takeUntilDestroyed(this.destroyRef),
        concatMap(() => {
          this.list.beforeDelete(id);
          return this.categoryService.deleteCategory(id).pipe(
            tap(() => this.notify.success('Category deleted successfully')),
            catchError(() => {
              this.notify.error('Failed to delete category');
              return EMPTY;
            }),
          );
        }),
      )
      .subscribe();
  }
}
