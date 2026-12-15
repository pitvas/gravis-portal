import { Observable, Subject } from 'rxjs';
import { ConfirmDialog } from '../../components/confirm-dialog/confirm-dialog';
import { AddCategoryDialog } from '../../components/add-category-dialog/add-category-dialog';
import { CATEGORY_KIND, ListPageHarness, setupListPage } from '../../testing/list-page-harness';
import { defineListPageSuite } from '../../testing/list-page-suite';
import { stubWebStorage } from '../../testing/memory-storage';

defineListPageSuite(CATEGORY_KIND);

describe('Category (страница)', () => {
  let h: ListPageHarness;
  const names = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

  beforeEach(() => {
    stubWebStorage();
    h = setupListPage(CATEGORY_KIND);
  });
  afterEach(() => {
    h.http.verify();
    vi.unstubAllGlobals();
  });

  it('список — ul[role=list] > li; ссылка и кнопки — соседи внутри li', async () => {
    await h.load(names(3));
    const items = h.el.querySelectorAll('ul[role="list"] > li');
    expect(items).toHaveLength(3);
    const first = items[0];
    expect(first.querySelector(':scope > a')!.textContent).toContain('Item 1');
    expect(first.querySelectorAll(':scope > button')).toHaveLength(2);
    // Зона нажатия — вся строка: stretched link.
    expect(first.className).toContain('relative');
    expect(first.querySelector('a')!.className).toContain('after:absolute');
  });

  it('ссылка ведёт в карточки категории, на «Edit» тоже есть data-id', async () => {
    await h.load(names(1));
    expect(h.q('a[data-id="i1"]')!.getAttribute('href')).toBe('/category/i1/cards');
    expect(h.q('button[data-id="i1"]')!.getAttribute('aria-label')).toBe('Edit category Item 1');
  });

  it('длинное название переносится, а не обрезается (нет truncate)', async () => {
    await h.enter();
    const req = h.get();
    req.flush({ items: [{ id: 'a', name: 'x'.repeat(200) }], page: 1, limit: 12, total: 1 });
    await h.settle();
    const name = h.q('li a span')!;
    expect(name.className).not.toContain('truncate');
    expect(name.className).toContain('break-words');
  });

  it('иконка «плюс» в Add Category скрыта от скринридера', async () => {
    await h.load(names(1));
    expect(h.button('Add Category').querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('удаление открывает alertdialog с aria-describedby на текст сообщения', async () => {
    await h.load(names(2));
    await h.click(h.button('Delete category Item 1'));
    const [dialog, config] = h.dialogCall();
    expect(dialog).toBe(ConfirmDialog);
    expect(config.role).toBe('alertdialog');
    expect(config.ariaDescribedBy).toBe('confirm-dialog-message');
    expect(config.data.message).toContain('"Item 1"');
    h.http.expectOne((r) => r.method === 'DELETE').flush({ success: true });
    await h.settle();
    expect(h.success).toHaveBeenCalledWith('Category deleted successfully');
    await h.reply(h.get(), [2], { total: 1 });
  });

  it('DELETE не отменяется уходом со страницы: ответ после ухода показывает успех, GET не уходит', async () => {
    await h.load(names(2));
    await h.click(h.button('Delete category Item 1'));
    const req = h.http.expectOne((r) => r.method === 'DELETE');
    await h.harness.navigateByUrl('/other');
    await h.settle();
    expect(req.cancelled).toBe(false);
    req.flush({ success: true });
    h.noGet();
    expect(h.success).toHaveBeenCalledWith('Category deleted successfully');
  });

  it('уход со страницы до подтверждения: DELETE не отправляется', async () => {
    await h.load(names(2));
    const closed = new Subject<boolean>();
    h.open.mockReturnValue({ afterClosed: () => closed });
    await h.click(h.button('Delete category Item 1'));
    await h.harness.navigateByUrl('/other');
    await h.settle();
    closed.next(true);
    h.http.expectNone((r) => r.method === 'DELETE');
  });

  it('ошибка DELETE: notify.error, а следующее удаление отправляет новый запрос', async () => {
    await h.load(names(3));
    await h.click(h.button('Delete category Item 2'));
    h.http.expectOne((r) => r.method === 'DELETE').flush(null, { status: 500, statusText: 'x' });
    expect(h.error).toHaveBeenCalledWith('Failed to delete category');
    await h.click(h.button('Delete category Item 3'));
    h.http.expectOne((r) => r.method === 'DELETE').flush({ success: true });
    await h.settle();
    await h.reply(h.get(), [1, 2], { total: 2 });
  });

  describe('add/edit: запись выполняет диалог через data.save', () => {
    interface Data {
      name?: string;
      save: (v: string) => Observable<unknown>;
    }

    it('Add: диалог без name; save шлёт POST и показывает успех', async () => {
      await h.load(names(2));
      await h.click(h.button('Add Category'));
      expect(h.open.mock.calls[0][0]).toBe(AddCategoryDialog);
      const data = h.dialogData<Data>();
      expect(data.name).toBeUndefined();
      data.save('Fresh').subscribe();
      const req = h.http.expectOne((r) => r.method === 'POST');
      expect(req.request.body).toEqual({ name: 'Fresh' });
      req.flush({ id: 'n1', name: 'Fresh' });
      expect(h.success).toHaveBeenCalledWith('Category added successfully');
      await h.settle();
      await h.reply(h.get({ page: 1 }), [1, 2], { total: 3 });
    });

    it('Add: ошибка POST не вызывает notify.error (ошибку показывает диалог) и GET не шлёт', async () => {
      await h.load(names(2));
      await h.click(h.button('Add Category'));
      h.dialogData<Data>()
        .save('Fresh')
        .subscribe({ error: () => undefined });
      h.http.expectOne((r) => r.method === 'POST').flush(null, { status: 500, statusText: 'x' });
      expect(h.error).not.toHaveBeenCalled();
      h.noGet();
    });

    it('Edit: диалог получает name; save шлёт PUT; ошибка — без notify.error', async () => {
      await h.load(names(2));
      await h.click(h.button('Edit category Item 2'));
      const data = h.dialogData<Data>();
      expect(data.name).toBe('Item 2');
      data.save('Renamed').subscribe({ error: () => undefined });
      const req = h.http.expectOne((r) => r.method === 'PUT');
      expect(req.request.url).toBe('/api/categories/i2');
      expect(req.request.body).toEqual({ name: 'Renamed' });
      req.flush(null, { status: 500, statusText: 'x' });
      expect(h.error).not.toHaveBeenCalled();
      h.noGet();
    });
  });
});
