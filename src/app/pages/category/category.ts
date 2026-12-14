import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  OnInit,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { KeyValuePipe } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { filter } from 'rxjs';
import { AddCategoryDialog } from '../../components/add-category-dialog/add-category-dialog';
import { ConfirmDialog, confirmDialogConfig } from '../../components/confirm-dialog/confirm-dialog';
import { CategoryService } from '../../services/category';
import { neighborId } from '../../services/list-focus';
import { NotifyService } from '../../services/notify';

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
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private destroyed = false;
  readonly categoryService = inject(CategoryService);

  private readonly rowLinks = viewChildren('rowLink', { read: ElementRef<HTMLElement> });
  private readonly addButton = viewChild<ElementRef<HTMLElement>>('addButton');
  private readonly results = viewChild<ElementRef<HTMLElement>>('results');

  readonly pageTitle = PAGE_TITLE;
  readonly isEmpty = computed(() => Object.keys(this.categoryService.categories()).length === 0);

  // Текст для постоянного live-региона. Регион обязан существовать в DOM до
  // появления сообщения: если создавать его вместе с текстом, скринридер
  // ничего не объявит — он реагирует на изменение содержимого уже
  // зарегистрированного региона, а не на его добавление.
  // Число читаем через untracked: сообщение должно меняться только со статусом
  // загрузки. Иначе каждое add/delete переписывало бы регион и скринридер
  // дублировал бы snackbar («Category added…» + «4 categories loaded»).
  readonly statusMessage = computed(() => {
    if (this.categoryService.isLoading()) return 'Loading categories';
    if (this.categoryService.hasError()) return 'Could not load categories';
    const count = untracked(() => Object.keys(this.categoryService.categories()).length);
    if (!count) return 'No categories yet';
    return count === 1 ? '1 category loaded' : `${count} categories loaded`;
  });

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => (this.destroyed = true));
    this.categoryService.loadCategories();
  }

  onRetry(): void {
    this.categoryService.loadCategories();
    // Кнопка Retry исчезает при переходе в loading, и фокус ушёл бы в body.
    // Контейнер результата живёт всегда — переносим фокус на него после рендера.
    afterNextRender(() => this.results()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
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
            this.notify.success('Category added successfully');
          },
          error: () => {
            this.notify.error('Failed to add category');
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
            this.notify.success('Category updated successfully');
          },
          error: () => {
            this.notify.error('Failed to update category');
          },
        });
      });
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
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        // Запись не привязываем к времени жизни вида — см. onAddCategory.
        this.categoryService.deleteCategory(id).subscribe({
          next: () => {
            const next = neighborId(this.rowIds(), id);
            this.categoryService.removeCategoryFromState(id);
            this.focusAfterDelete(next);
            this.notify.success('Category deleted successfully');
          },
          error: () => {
            this.notify.error('Failed to delete category');
          },
        });
      });
  }

  private rowIds(): string[] {
    return this.rowLinks().map((l) => l.nativeElement.dataset['id'] ?? '');
  }

  // Строка уже удалена из стора, но из DOM уйдёт только после рендера — фокусируем
  // сосед/Add именно тогда. Список опустел — фокус на Add Category.
  private focusAfterDelete(neighbor: string | undefined): void {
    // Ответ DELETE может прийти после ухода со страницы (запись не отменяем):
    // инжектор уничтоженного компонента для afterNextRender уже недоступен.
    if (this.destroyed) return;
    afterNextRender(
      () => {
        const link = this.rowLinks().find((l) => l.nativeElement.dataset['id'] === neighbor);
        (link ?? this.addButton())?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }
}
