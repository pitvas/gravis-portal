import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import {
  AddCategoryDialog,
  AddCategoryDialogData,
} from '../../components/add-category-dialog/add-category-dialog';
import { ConfirmDialog } from '../../components/confirm-dialog/confirm-dialog';
import { CategoryService } from '../../services/category';
import { NotifyService } from '../../services/notify';
import { Category } from './category';

const API = '/api/categories';
const THREE = { a: { name: 'Alpha' }, b: { name: 'Beta' }, c: { name: 'Gamma' } };

describe('Category (страница)', () => {
  let fixture: ComponentFixture<Category>;
  let component: Category;
  let httpMock: HttpTestingController;
  let open: ReturnType<typeof vi.fn>;
  let success: ReturnType<typeof vi.fn>;
  let error: ReturnType<typeof vi.fn>;

  const el = () => fixture.nativeElement as HTMLElement;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const status = () => el().querySelector('[role="status"]')!.textContent!.trim();
  const link = (id: string) => el().querySelector<HTMLElement>(`a[data-id="${id}"]`);
  const addButton = () =>
    Array.from(el().querySelectorAll('button')).find((b) =>
      b.textContent!.includes('Add Category'),
    )!;

  async function create(categories: Record<string, { name: string }> = THREE): Promise<void> {
    fixture = TestBed.createComponent(Category);
    component = fixture.componentInstance;
    fixture.detectChanges();
    httpMock.expectOne(API).flush({ categories });
    await settle();
  }

  async function deleteCategory(id: string): Promise<void> {
    component.onDeleteCategory(id, id);
    httpMock.expectOne(`${API}/${id}`).flush({ success: true });
    await settle();
  }

  beforeEach(() => {
    open = vi.fn(() => ({ afterClosed: () => of(true) }));
    success = vi.fn();
    error = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: MatDialog, useValue: { open } },
        { provide: NotifyService, useValue: { success, error } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('список — ul[role=list] > li; ссылка и кнопки — соседи внутри li', async () => {
    await create();
    const list = el().querySelector('ul[role="list"]')!;
    const items = list.querySelectorAll(':scope > li');
    expect(items).toHaveLength(3);
    const first = items[0];
    expect(first.querySelector(':scope > a')!.textContent).toContain('Alpha');
    expect(first.querySelectorAll(':scope > button')).toHaveLength(2);
    // Зона нажатия — вся строка: stretched link.
    expect(first.className).toContain('relative');
    expect(first.querySelector('a')!.className).toContain('after:absolute');
  });

  it('длинное название переносится, а не обрезается (нет truncate)', async () => {
    await create({ a: { name: 'x'.repeat(200) } });
    const name = el().querySelector('li a span')!;
    expect(name.className).not.toContain('truncate');
    expect(name.className).toContain('break-words');
  });

  describe('live-статус', () => {
    it('число с правильным склонением: 1 category / N categories', async () => {
      await create({ a: { name: 'Alpha' } });
      expect(status()).toBe('1 category loaded');
    });

    it('N categories', async () => {
      await create();
      expect(status()).toBe('3 categories loaded');
    });

    it('add/delete не меняют текст региона (иначе дублирует snackbar)', async () => {
      await create();
      TestBed.inject(CategoryService).addCategoryToState('d', 'Delta');
      await settle();
      expect(el().querySelectorAll('li')).toHaveLength(4);
      expect(status()).toBe('3 categories loaded');

      await deleteCategory('a');
      expect(status()).toBe('3 categories loaded');
    });

    it('смена статуса загрузки обновляет сообщение', async () => {
      await create();
      component.onRetry();
      await settle();
      expect(status()).toBe('Loading categories');
      httpMock.expectOne(API).flush({ categories: { a: { name: 'Alpha' } } });
      await settle();
      expect(status()).toBe('1 category loaded');
    });
  });

  describe('фокус после удаления', () => {
    it('переходит на ссылку следующей строки', async () => {
      await create();
      link('b')!.focus();
      await deleteCategory('b');
      expect(link('b')).toBeNull();
      expect(document.activeElement).toBe(link('c'));
    });

    it('удалена последняя строка — фокус на предыдущей', async () => {
      await create();
      await deleteCategory('c');
      expect(document.activeElement).toBe(link('b'));
    });

    it('список опустел — фокус на кнопке Add Category', async () => {
      await create({ a: { name: 'Alpha' } });
      await deleteCategory('a');
      expect(el().querySelector('ul')).toBeNull();
      expect(document.activeElement).toBe(addButton());
    });

    it('ошибка удаления: список не меняется, фокус не трогаем, ошибка через notify.error', async () => {
      await create();
      component.onDeleteCategory('b', 'b');
      httpMock.expectOne(`${API}/b`).flush({}, { status: 500, statusText: 'Server Error' });
      await settle();
      expect(el().querySelectorAll('li')).toHaveLength(3);
      expect(error).toHaveBeenCalledWith('Failed to delete category');
      expect(success).not.toHaveBeenCalled();
    });
  });

  it('Retry: фокус переходит на контейнер результата, а не теряется в body', async () => {
    fixture = TestBed.createComponent(Category);
    component = fixture.componentInstance;
    fixture.detectChanges();
    httpMock.expectOne(API).flush({}, { status: 500, statusText: 'Server Error' });
    await settle();

    const retry = el().querySelector<HTMLButtonElement>('button[mat-flat-button]')!;
    expect(retry.type).toBe('button');
    retry.focus();
    retry.click();
    await settle();

    const container = el().querySelector<HTMLElement>('div[tabindex="-1"]')!;
    expect(el().querySelector('button[mat-flat-button]')).toBeNull();
    expect(document.activeElement).toBe(container);
    httpMock.expectOne(API).flush({ categories: THREE });
  });

  it('удаление открывает alertdialog с aria-describedby на текст сообщения', async () => {
    await create();
    component.onDeleteCategory('a', 'Alpha');
    httpMock.expectOne(`${API}/a`).flush({ success: true });
    const [dialog, config] = open.mock.calls[0];
    expect(dialog).toBe(ConfirmDialog);
    expect(config.role).toBe('alertdialog');
    expect(config.ariaDescribedBy).toBe('confirm-dialog-message');
    expect(config.data.message).toContain('"Alpha"');
    await settle();
    expect(success).toHaveBeenCalledWith('Category deleted successfully');
  });

  it('DELETE не отменяется уходом со страницы: ответ после destroy убирает категорию и показывает успех', async () => {
    await create();
    component.onDeleteCategory('a', 'Alpha');
    const req = httpMock.expectOne(`${API}/a`);
    fixture.destroy();
    expect(req.cancelled).toBe(false);
    req.flush({ success: true });
    expect(Object.keys(TestBed.inject(CategoryService).categories())).not.toContain('a');
    expect(success).toHaveBeenCalledWith('Category deleted successfully');
  });

  it('уход со страницы до подтверждения: DELETE не отправляется', async () => {
    await create();
    const closed = new Subject<boolean>();
    open.mockReturnValue({ afterClosed: () => closed });
    component.onDeleteCategory('a', 'Alpha');
    fixture.destroy();
    closed.next(true);
    httpMock.expectNone(`${API}/a`);
  });

  it('после ошибки DELETE следующее удаление отправляет новый запрос', async () => {
    await create();
    component.onDeleteCategory('b', 'b');
    httpMock.expectOne(`${API}/b`).flush({}, { status: 500, statusText: 'Server Error' });
    await deleteCategory('a');
    expect(success).toHaveBeenCalledWith('Category deleted successfully');
  });

  it('иконка «плюс» в Add Category скрыта от скринридера', async () => {
    await create();
    expect(addButton().querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
  });

  describe('add/edit: запись выполняет диалог через data.save', () => {
    const dialogData = (): AddCategoryDialogData => open.mock.calls.at(-1)![1].data;

    it('Add: открывает диалог без name; save шлёт POST, обновляет стор и показывает успех', async () => {
      await create();
      component.onAddCategory();
      const [dialog] = open.mock.calls.at(-1)!;
      expect(dialog).toBe(AddCategoryDialog);
      expect(dialogData().name).toBeUndefined();
      // До вызова save запроса нет (httpMock.verify в afterEach это проверит).
      let done = false;
      dialogData()
        .save('Delta')
        .subscribe(() => (done = true));
      const req = httpMock.expectOne(API);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ name: 'Delta' });
      req.flush({ id: 'd', name: 'Delta' });
      expect(done).toBe(true);
      expect(TestBed.inject(CategoryService).categories()['d']).toEqual({ name: 'Delta' });
      expect(success).toHaveBeenCalledWith('Category added successfully');
    });

    it('Add: ошибка POST не меняет стор и не вызывает notify.error (ошибку показывает диалог)', async () => {
      await create();
      component.onAddCategory();
      let failed = false;
      dialogData()
        .save('Delta')
        .subscribe({ error: () => (failed = true) });
      httpMock.expectOne(API).flush({}, { status: 500, statusText: 'Server Error' });
      expect(failed).toBe(true);
      expect(Object.keys(TestBed.inject(CategoryService).categories())).toHaveLength(3);
      expect(error).not.toHaveBeenCalled();
      expect(success).not.toHaveBeenCalled();
    });

    it('Edit: диалог получает name; save шлёт PUT и обновляет стор', async () => {
      await create();
      component.onEditCategory('a', 'Alpha');
      expect(dialogData().name).toBe('Alpha');
      dialogData().save('Alpha2').subscribe();
      const req = httpMock.expectOne(`${API}/a`);
      expect(req.request.method).toBe('PUT');
      req.flush({ id: 'a', name: 'Alpha2' });
      expect(TestBed.inject(CategoryService).categories()['a']).toEqual({ name: 'Alpha2' });
      expect(success).toHaveBeenCalledWith('Category updated successfully');
    });

    it('Edit: ошибка PUT — стор прежний, notify.error не вызывается', async () => {
      await create();
      component.onEditCategory('a', 'Alpha');
      dialogData()
        .save('Alpha2')
        .subscribe({ error: () => undefined });
      httpMock.expectOne(`${API}/a`).flush({}, { status: 500, statusText: 'Server Error' });
      expect(TestBed.inject(CategoryService).categories()['a']).toEqual({ name: 'Alpha' });
      expect(error).not.toHaveBeenCalled();
    });

    it('запись не отменяется уходом со страницы: ответ после destroy всё равно кладётся в стор', async () => {
      await create();
      component.onAddCategory();
      dialogData().save('Delta').subscribe();
      const req = httpMock.expectOne(API);
      fixture.destroy();
      expect(req.cancelled).toBe(false);
      req.flush({ id: 'd', name: 'Delta' });
      expect(TestBed.inject(CategoryService).categories()['d']).toEqual({ name: 'Delta' });
    });
  });
});
