import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  OnInit,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { KeyValuePipe } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { filter } from 'rxjs';
import { AddCategoryDialog } from '../../components/add-category-dialog/add-category-dialog';
import { ConfirmDialog } from '../../components/confirm-dialog/confirm-dialog';
import { CategoryService } from '../../services/category';

const PAGE_TITLE = 'Categories';

@Component({
  selector: 'app-category',
  imports: [KeyValuePipe, MatIconModule, MatButtonModule, MatProgressSpinnerModule, RouterLink],
  templateUrl: './category.html',
  styleUrl: './category.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Category implements OnInit {
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  readonly categoryService = inject(CategoryService);

  readonly pageTitle = PAGE_TITLE;
  readonly isEmpty = computed(() => Object.keys(this.categoryService.categories()).length === 0);

  // Текст для постоянного live-региона. Регион обязан существовать в DOM до
  // появления сообщения: если создавать его вместе с текстом, скринридер
  // ничего не объявит — он реагирует на изменение содержимого уже
  // зарегистрированного региона, а не на его добавление.
  readonly statusMessage = computed(() => {
    if (this.categoryService.isLoading()) return 'Loading categories';
    if (this.categoryService.hasError()) return 'Could not load categories';
    const count = Object.keys(this.categoryService.categories()).length;
    return count ? `${count} categories loaded` : 'No categories yet';
  });

  ngOnInit(): void {
    this.categoryService.loadCategories();
  }

  onRetry(): void {
    this.categoryService.loadCategories();
  }

  onAddCategory(): void {
    this.dialog
      .open(AddCategoryDialog, { width: '90vw', maxWidth: '400px' })
      .afterClosed()
      .pipe(
        filter((name: string | undefined): name is string => !!name),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((name) => {
        // Без takeUntilDestroyed: отписка от HttpClient обрывает запрос
        // (xhr.abort), и уход со страницы отменял бы уже отправленную запись —
        // категория не создалась бы, а пользователь не увидел бы ни ошибки,
        // ни успеха. Отменять можно чтение, но не запись.
        this.categoryService.addCategory(name).subscribe({
          next: (res) => {
            this.categoryService.addCategoryToState(res.id, res.name);
            this.snackBar.open('Category added successfully', 'Close', { duration: 3000 });
          },
          error: () => {
            this.snackBar.open('Failed to add category', 'Close', { duration: 3000 });
          },
        });
      });
  }

  onEditCategory(id: string, name: string): void {
    this.dialog
      .open(AddCategoryDialog, { width: '90vw', maxWidth: '400px', data: { name } })
      .afterClosed()
      .pipe(
        filter((newName: string | undefined): newName is string => !!newName),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((newName) => {
        // Запись не привязываем к времени жизни вида — см. onAddCategory.
        this.categoryService.updateCategory(id, newName).subscribe({
          next: () => {
            this.categoryService.updateCategoryInState(id, newName);
            this.snackBar.open('Category updated successfully', 'Close', { duration: 3000 });
          },
          error: () => {
            this.snackBar.open('Failed to update category', 'Close', { duration: 3000 });
          },
        });
      });
  }

  onDeleteCategory(id: string, name: string): void {
    this.dialog
      .open(ConfirmDialog, {
        width: '90vw',
        maxWidth: '400px',
        data: {
          title: 'Delete Category',
          message: `Are you sure you want to delete "${name}"? All cards in this category will also be deleted.`,
        },
      })
      .afterClosed()
      .pipe(
        filter((confirmed: boolean) => confirmed),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        // Запись не привязываем к времени жизни вида — см. onAddCategory.
        this.categoryService.deleteCategory(id).subscribe({
          next: () => {
            this.categoryService.removeCategoryFromState(id);
            this.snackBar.open('Category deleted successfully', 'Close', { duration: 3000 });
          },
          error: () => {
            this.snackBar.open('Failed to delete category', 'Close', { duration: 3000 });
          },
        });
      });
  }
}
