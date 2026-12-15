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
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { KeyValuePipe } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import {
  EMPTY,
  Subject,
  catchError,
  concatMap,
  filter,
  map,
  merge,
  startWith,
  switchMap,
  tap,
} from 'rxjs';
import {
  AddCategoryDialog,
  AddCategoryDialogData,
} from '../../components/add-category-dialog/add-category-dialog';
import { ConfirmDialog, confirmDialogConfig } from '../../components/confirm-dialog/confirm-dialog';
import { CategoryService } from '../../services/category';
import { neighborId } from '../../services/list-focus';
import { SearchService } from '../../services/search';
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
  readonly search = inject(SearchService);

  // Retry — отдельные триггеры: toObservable(signal) молчит, если значение не изменилось.
  private readonly retryList$ = new Subject<void>();
  private readonly retrySearch$ = new Subject<void>();

  private readonly rowLinks = viewChildren('rowLink', { read: ElementRef<HTMLElement> });
  private readonly addButton = viewChild<ElementRef<HTMLElement>>('addButton');
  private readonly results = viewChild<ElementRef<HTMLElement>>('results');

  readonly pageTitle = PAGE_TITLE;
  // Пустота — того списка, что на экране: при поиске найденного, иначе полного.
  readonly isEmpty = computed(() => Object.keys(this.categoryService.shown()).length === 0);

  // Текст для постоянного live-региона. Регион обязан существовать в DOM до
  // появления сообщения: если создавать его вместе с текстом, скринридер
  // ничего не объявит — он реагирует на изменение содержимого уже
  // зарегистрированного региона, а не на его добавление.
  // Число читаем через untracked: сообщение должно меняться только со статусом
  // загрузки. Иначе каждое add/delete переписывало бы регион и скринридер
  // дублировал бы snackbar («Category added…» + «4 categories loaded»).
  readonly statusMessage = computed(() => {
    if (this.categoryService.searchPending() || this.categoryService.isSearching())
      return this.searchMessage();
    if (this.categoryService.isLoading()) return 'Loading categories';
    if (this.categoryService.hasError()) return 'Could not load categories';
    const count = untracked(() => Object.keys(this.categoryService.categories()).length);
    if (!count) return 'No categories yet';
    return count === 1 ? '1 category loaded' : `${count} categories loaded`;
  });

  // «Searching» всегда стоит между двумя итогами, поэтому одинаковый итог двух запросов
  // подряд всё равно объявляется. Число — через untracked, как выше.
  private searchMessage(): string {
    if (this.categoryService.searchPending() || this.categoryService.shownLoading())
      return 'Searching categories';
    if (this.categoryService.shownError()) return 'Could not search categories';
    const count = untracked(() => Object.keys(this.categoryService.found()).length);
    if (!count) return 'No categories found';
    return count === 1 ? '1 category found' : `${count} categories found`;
  }

  constructor() {
    // Применённый запрос уходит в сервис; первый прогон (запрос пуст) заодно сбрасывает поиск,
    // оставшийся от прошлого захода. Retry поиска молчит, пока в пути новый запрос: иначе в поле
    // остался бы один запрос, а в списке другой. switchMap отменяет прежний запрос поиска и
    // не трогает загрузку полного списка (у неё свой конвейер).
    merge(
      toObservable(this.search.query),
      this.retrySearch$.pipe(
        filter(() => !this.categoryService.searchPending()),
        map(() => this.categoryService.searchQuery()),
      ),
    )
      .pipe(
        switchMap((query) => this.categoryService.search(query)),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      // Запрос поиска отменит takeUntilDestroyed; здесь только сбрасываем найденное.
      this.categoryService.resetSearch();
    });
    this.search.enter('categories');
    // Загрузка списка: вход на страницу и Retry; новый запрос отменяет прежний.
    this.retryList$
      .pipe(
        startWith(undefined),
        switchMap(() => this.categoryService.loadCategories()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  onRetry(): void {
    if (this.categoryService.isSearching()) this.retrySearch$.next();
    else this.retryList$.next();
    // Кнопка Retry исчезает при переходе в loading, и фокус ушёл бы в body.
    // Контейнер результата живёт всегда — переносим фокус на него после рендера.
    afterNextRender(() => this.results()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  // «Clear» в строке результатов (< 768 px). Кнопка исчезает вместе с запросом, поэтому
  // фокус переносим на контейнер результата, как после Retry.
  onClearSearch(): void {
    this.search.clear();
    afterNextRender(() => this.results()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  onAddCategory(): void {
    // Запись выполняет сам диалог (save): он закрывается только после успеха, а при
    // ошибке остаётся открытым с введённым именем и показывает inline-ошибку.
    // Стор и snackbar обновляем в tap — они отработают, даже если диалог успели
    // закрыть до ответа (Back браузера, уход с MainLayout). Конвейер в диалоге отписывается
    // от триггера до отправки, но не от запроса: отписка от HttpClient обрывает его
    // (xhr.abort), а отменять можно чтение, но не запись.
    const data: AddCategoryDialogData = {
      save: (name) =>
        this.categoryService.addCategory(name).pipe(
          tap((res) => {
            this.categoryService.addCategoryToState(res.id, res.name);
            this.notify.success('Category added successfully');
          }),
        ),
    };
    this.dialog.open(AddCategoryDialog, { width: '90vw', maxWidth: '400px', data });
  }

  onEditCategory(id: string, name: string): void {
    // Запись не привязываем к времени жизни вида — см. onAddCategory.
    const data: AddCategoryDialogData = {
      name,
      save: (newName) =>
        this.categoryService.updateCategory(id, newName).pipe(
          tap(() => {
            this.categoryService.updateCategoryInState(id, newName);
            this.notify.success('Category updated successfully');
          }),
        ),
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
        // DELETE доезжает (отписка обрывает xhr, а сервер мог его применить); стор и snackbar
        // обновляет tap внутреннего запроса.
        takeUntilDestroyed(this.destroyRef),
        concatMap(() =>
          this.categoryService.deleteCategory(id).pipe(
            tap(() => {
              const next = neighborId(this.rowIds(), id);
              this.categoryService.removeCategoryFromState(id);
              this.focusAfterDelete(next);
              this.notify.success('Category deleted successfully');
            }),
            catchError(() => {
              this.notify.error('Failed to delete category');
              return EMPTY;
            }),
          ),
        ),
      )
      .subscribe();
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
        // Последняя запись выдачи: на её месте плашка «No … match», фокус — на контейнер.
        const fallback = this.categoryService.isSearching() ? this.results() : this.addButton();
        (link ?? fallback)?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }
}
