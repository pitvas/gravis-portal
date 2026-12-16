import { By } from '@angular/platform-browser';
import { MatTooltip } from '@angular/material/tooltip';
import { Observable, Subject } from 'rxjs';
import { AddCardDialog } from '../../components/add-card-dialog/add-card-dialog';
import { ConfirmDialog } from '../../components/confirm-dialog/confirm-dialog';
import { PlayDialog } from '../../components/play-dialog/play-dialog';
import { CARDS_KIND, ListPageHarness, setupListPage } from '../../testing/list-page-harness';
import { defineListPageSuite } from '../../testing/list-page-suite';
import { stubWebStorage } from '../../testing/memory-storage';

defineListPageSuite(CARDS_KIND);

describe('Cards (страница)', () => {
  let h: ListPageHarness;
  const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  const playButton = () => h.q<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
  const tooltip = () =>
    h.harness.fixture.debugElement.query(By.directive(MatTooltip)).injector.get(MatTooltip);
  const menuOpen = () => document.querySelector('.mat-mdc-menu-panel') !== null;

  beforeEach(() => {
    stubWebStorage();
    h = setupListPage(CARDS_KIND);
  });
  afterEach(() => {
    h.http.verify();
    vi.unstubAllGlobals();
  });

  it('карточки — ul[role=list] > li, заголовок h2 идёт в DOM раньше кнопок', async () => {
    await h.load(ids(3));
    const items = h.el.querySelectorAll('ul[role="list"] > li');
    expect(items).toHaveLength(3);
    const children = [...items[0].children].map((c) => c.tagName);
    expect(children.indexOf('H2')).toBeLessThan(children.indexOf('BUTTON'));
  });

  it('колонки сетки считаются по ширине main (@container): 2 от 30rem, 3 от 46rem, не по окну', async () => {
    await h.load(ids(3));
    const grid = h.q('ul[role="list"]')!;
    expect(grid.classList).toContain('grid-cols-1');
    expect(grid.classList).toContain('@min-[30rem]:grid-cols-2');
    expect(grid.classList).toContain('@min-[46rem]:grid-cols-3');
    expect(grid.className).not.toMatch(/(^|\s)(md|lg):grid-cols/);
  });

  it('длинный текст переносится: break-words у title/definition, min-w-0 у li', async () => {
    await h.load(ids(1));
    expect(h.q('li')!.className).toContain('min-w-0');
    expect(h.q('li h2')!.className).toContain('break-words');
    expect(h.q('li p')!.className).toContain('break-words');
  });

  it('иконка «плюс» в Add Card скрыта от скринридера', async () => {
    await h.load(ids(1));
    expect(h.button('Add Card').querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
  });

  describe('Show/Hide Notes', () => {
    const withNotes = (n: number) =>
      ids(n).map((i) => ({
        id: `i${i}`,
        title: `Item ${i}`,
        definition: `def ${i}`,
        notes: i === 1 ? 'my notes' : '',
      }));

    async function loadNotes(url?: string) {
      await h.enter(url);
      h.get().flush({ items: withNotes(2), page: 1, limit: 12, total: 100, totalAll: 100 });
      await h.settle();
    }

    it('type=button, aria-expanded и aria-controls на существующий блок заметок', async () => {
      await loadNotes();
      const toggle = h.q<HTMLButtonElement>('button[aria-controls]')!;
      expect(toggle.type).toBe('button');
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      const panel = h.q(`#${toggle.getAttribute('aria-controls')}`)!;
      expect(panel.hidden).toBe(true);
      await h.click(toggle);
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(panel.hidden).toBe(false);
      expect(panel.textContent).toContain('my notes');
      expect(toggle.textContent).toContain('Hide Notes');
    });

    it('у карточки без notes кнопки нет', async () => {
      await h.load(ids(2));
      expect(h.q('button[aria-controls]')).toBeNull();
    });

    it('раскрытые заметки сбрасываются при смене страницы и порядка, перезапрос после операции их не трогает', async () => {
      await loadNotes();
      const open = async () => {
        await h.click(h.q<HTMLButtonElement>('button[aria-controls]')!);
        expect(h.q('button[aria-controls]')!.getAttribute('aria-expanded')).toBe('true');
      };
      await open();
      // Правка: перезапрос после операции.
      await h.click(h.button('Edit card Item 2'));
      h.dialogData<{ save: (v: unknown) => Observable<unknown> }>()
        .save(CARDS_KIND.payload)
        .subscribe();
      h.http.expectOne((r) => r.method === 'PUT').flush({ id: 'i2', ...CARDS_KIND.payload });
      await h.settle();
      h.get().flush({ items: withNotes(2), page: 1, limit: 12, total: 100, totalAll: 100 });
      await h.settle();
      expect(h.q('button[aria-controls]')!.getAttribute('aria-expanded')).toBe('true');
      // Смена страницы.
      await h.click(h.pageButton(2));
      h.get({ page: 2 }).flush({
        items: withNotes(2),
        page: 2,
        limit: 12,
        total: 100,
        totalAll: 100,
      });
      await h.settle();
      expect(h.q('button[aria-controls]')!.getAttribute('aria-expanded')).toBe('false');
      // Смена порядка.
      await open();
      await h.choose('title-asc');
      h.get({ page: 1, sort: 'title-asc' }).flush({
        items: withNotes(2),
        page: 1,
        limit: 12,
        total: 100,
        totalAll: 100,
      });
      await h.settle();
      expect(h.q('button[aria-controls]')!.getAttribute('aria-expanded')).toBe('false');
      // Новый запрос.
      await open();
      await h.applySearch('my');
      h.get({ q: 'my' }).flush({
        items: withNotes(2),
        page: 1,
        limit: 12,
        total: 2,
        totalAll: 100,
      });
      await h.settle();
      expect(h.q('button[aria-controls]')!.getAttribute('aria-expanded')).toBe('false');
    });
  });

  describe('смена категории', () => {
    it('смена :id открывает первую страницу, записей прежней категории на экране нет', async () => {
      await h.load(ids(12), { page: 3, total: 100, totalAll: 100 }, '/category/c1/cards?page=3');
      await h.harness.navigateByUrl('/category/c2/cards');
      await h.settle();
      expect(h.labels).toHaveLength(0);
      const req = h.http.expectOne((r) => r.url === '/api/cards/c2');
      expect(req.request.params.get('page')).toBe('1');
      req.flush({ ...h.body([5]), totalAll: 1 });
      await h.settle();
      expect(h.labels).toHaveLength(1);
    });

    it('смена :id сбрасывает запрос и отменяет поиск прежней категории', async () => {
      await h.load(ids(3));
      await h.applySearch('pass');
      const first = h.get({ q: 'pass' });
      await h.harness.navigateByUrl('/category/c2/cards');
      await h.settle();
      expect(first.cancelled).toBe(true);
      expect(h.search.query()).toBe('');
      h.http.expectOne((r) => r.url === '/api/cards/c2' && !r.params.has('q')).flush(h.body([1]));
    });

    it('ответ записи по другой категории не перезапрашивает эту страницу', async () => {
      await h.load(ids(3));
      await h.click(h.button('Add Card'));
      const data = h.dialogData<{ save: (v: unknown) => Observable<unknown> }>();
      data.save(CARDS_KIND.payload).subscribe();
      await h.harness.navigateByUrl('/category/c2/cards');
      await h.settle();
      h.http.expectOne((r) => r.url === '/api/cards/c2').flush({ ...h.body([7]), totalAll: 1 });
      h.http.expectOne((r) => r.method === 'POST').flush({ id: 'n', ...CARDS_KIND.payload });
      await h.settle();
      h.noGet();
    });
  });

  describe('кнопка Play: по totalAll последнего ответа', () => {
    it('меньше 10: aria-disabled без нативного disabled, тултип 1000/1000, видимой подсказки нет', async () => {
      await h.load(ids(9), { totalAll: 9 });
      expect(playButton().getAttribute('aria-disabled')).toBe('true');
      expect(playButton().disabled).toBe(false);
      expect(h.q('#play-hint')).toBeNull();
      expect(tooltip().message).toBe('Add at least 10 cards to play');
      expect(tooltip().showDelay).toBe(1000);
      expect(tooltip().hideDelay).toBe(1000);
    });

    it('меньше 10: клик, Enter и Space меню не открывают; кнопка фокусируема', async () => {
      await h.load(ids(9), { totalAll: 9 });
      const press = (key: string) =>
        playButton().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      playButton().click();
      press('Enter');
      press(' ');
      await h.settle();
      expect(menuOpen()).toBe(false);
      playButton().focus();
      expect(document.activeElement).toBe(playButton());
    });

    it('10 и больше: нет aria-disabled, сообщение тултипа пустое, клик открывает меню', async () => {
      await h.load(ids(12), { total: 100, totalAll: 10 });
      expect(playButton().hasAttribute('aria-disabled')).toBe(false);
      expect(tooltip().message).toBe('');
      expect(playButton().hasAttribute('aria-describedby')).toBe(false);
      await h.click(playButton());
      expect(menuOpen()).toBe(true);
    });

    it('число неизвестно (первая загрузка и её ошибка): сообщение тултипа пустое', async () => {
      await h.enter();
      expect(tooltip().message).toBe('');
      await h.fail(h.get());
      expect(tooltip().message).toBe('');
    });

    it('доступность не зависит от страницы и запроса: totalAll 30 при поиске с тремя найденными', async () => {
      await h.load(ids(3), { total: 30, totalAll: 30 });
      await h.applySearch('xx');
      await h.reply(h.get({ q: 'xx' }), ids(3), { total: 3, totalAll: 30 });
      expect(playButton().hasAttribute('aria-disabled')).toBe(false);
      await h.applySearch('zzz');
      await h.reply(h.get({ q: 'zzz' }), [], { total: 0, totalAll: 30 });
      expect(playButton().hasAttribute('aria-disabled')).toBe(false);
    });

    it('перезагрузка списка кнопку и тултип не меняет', async () => {
      await h.load(ids(9), { totalAll: 9 });
      await h.click(h.button('Delete card Item 1'));
      h.http.expectOne((r) => r.method === 'DELETE').flush({ success: true });
      await h.settle();
      expect(tooltip().message).toBe('Add at least 10 cards to play');
      await h.reply(h.get(), ids(9).slice(1), { totalAll: 8 });
      expect(tooltip().message).toBe('Add at least 10 cards to play');
    });

    it('тёмный текст на accent-500, hover на accent-400', async () => {
      await h.load(ids(3));
      expect(playButton().className).toContain('bg-accent-500');
      expect(playButton().className).toContain('text-text-primary');
      expect(playButton().className).toContain('not-aria-disabled:hover:bg-accent-400');
    });

    it('режим открывает PlayDialog: restoreFocus — кнопка Play, load берёт все карточки категории', async () => {
      await h.load(ids(12), { total: 100, totalAll: 100 });
      await h.click(playButton());
      const third = [...document.querySelectorAll<HTMLElement>('button[mat-menu-item]')].find((b) =>
        b.textContent!.includes('Mode Third'),
      )!;
      third.click();
      await h.settle();
      const [component, config] = h.dialogCall();
      expect(component).toBe(PlayDialog);
      expect(config.restoreFocus).toBe(playButton());
      expect(config.data.quiz).toBe(true);
      let got: unknown[] | undefined;
      config.data.load().subscribe((cards) => (got = cards));
      const req = h.http.expectOne('/api/cards/c1');
      expect(req.request.params.keys()).toEqual([]);
      req.flush({ a: { title: 't', definition: 'd', notes: '' } });
      expect(got).toEqual([{ title: 't', definition: 'd', notes: '' }]);
    });

    it('категория в load фиксируется на момент открытия окна', async () => {
      await h.load(ids(12), { total: 100, totalAll: 100 });
      await h.click(playButton());
      [...document.querySelectorAll<HTMLElement>('button[mat-menu-item]')][0].click();
      await h.settle();
      const load = h.dialogCall()[1].data.load;
      await h.harness.navigateByUrl('/category/c2/cards');
      await h.settle();
      h.http.expectOne((r) => r.url === '/api/cards/c2').flush({ ...h.body([1]), totalAll: 1 });
      load().subscribe();
      h.http.expectOne('/api/cards/c1').flush({});
    });
  });

  describe('удаление и запись', () => {
    it('удаление открывает alertdialog с aria-describedby, успех — через notify', async () => {
      await h.load(ids(3));
      await h.click(h.button('Delete card Item 1'));
      const [dialog, config] = h.dialogCall();
      expect(dialog).toBe(ConfirmDialog);
      expect(config.role).toBe('alertdialog');
      expect(config.ariaDescribedBy).toBe('confirm-dialog-message');
      h.http.expectOne((r) => r.method === 'DELETE').flush({ success: true });
      await h.settle();
      expect(h.success).toHaveBeenCalledWith('Card deleted successfully');
      await h.reply(h.get(), [2, 3], { total: 2 });
    });

    it('DELETE не отменяется уходом со страницы: успех показан, GET не уходит', async () => {
      await h.load(ids(3));
      await h.click(h.button('Delete card Item 1'));
      const req = h.http.expectOne((r) => r.method === 'DELETE');
      await h.harness.navigateByUrl('/other');
      await h.settle();
      expect(req.cancelled).toBe(false);
      req.flush({ success: true });
      h.noGet();
      expect(h.success).toHaveBeenCalledWith('Card deleted successfully');
    });

    it('уход со страницы до подтверждения: DELETE не отправляется', async () => {
      await h.load(ids(3));
      const closed = new Subject<boolean>();
      h.open.mockReturnValue({ afterClosed: () => closed });
      await h.click(h.button('Delete card Item 1'));
      await h.harness.navigateByUrl('/other');
      await h.settle();
      closed.next(true);
      h.http.expectNone((r) => r.method === 'DELETE');
    });

    it('ошибка DELETE: notify.error, следующее удаление отправляет новый запрос', async () => {
      await h.load(ids(3));
      await h.click(h.button('Delete card Item 1'));
      h.http.expectOne((r) => r.method === 'DELETE').flush(null, { status: 500, statusText: 'x' });
      expect(h.error).toHaveBeenCalledWith('Failed to delete card');
      await h.click(h.button('Delete card Item 2'));
      h.http.expectOne((r) => r.method === 'DELETE').flush({ success: true });
      await h.settle();
      await h.reply(h.get(), [1, 3], { total: 2 });
    });

    interface Data {
      card?: unknown;
      save: (v: unknown) => Observable<unknown>;
    }

    it('Add: диалог без card; save шлёт POST в категорию и показывает успех', async () => {
      await h.load(ids(3));
      await h.click(h.button('Add Card'));
      expect(h.open.mock.calls[0][0]).toBe(AddCardDialog);
      const data = h.dialogData<Data>();
      expect(data.card).toBeUndefined();
      data.save(CARDS_KIND.payload).subscribe();
      const req = h.http.expectOne((r) => r.method === 'POST');
      expect(req.request.url).toBe('/api/cards/c1');
      req.flush({ id: 'n', ...CARDS_KIND.payload });
      expect(h.success).toHaveBeenCalledWith('Card added successfully');
      await h.settle();
      await h.reply(h.get({ page: 1 }), ids(3), { total: 4 });
    });

    it('Add: ошибка POST — notify.error не вызывается (ошибку показывает диалог), GET не уходит', async () => {
      await h.load(ids(3));
      await h.click(h.button('Add Card'));
      h.dialogData<Data>()
        .save(CARDS_KIND.payload)
        .subscribe({ error: () => undefined });
      h.http.expectOne((r) => r.method === 'POST').flush(null, { status: 500, statusText: 'x' });
      expect(h.error).not.toHaveBeenCalled();
      h.noGet();
    });

    it('Edit: диалог получает card; save шлёт PUT; ошибка — без notify.error', async () => {
      await h.load(ids(3));
      await h.click(h.button('Edit card Item 2'));
      const data = h.dialogData<Data>();
      expect(data.card).toEqual({ title: 'Item 2', definition: 'def 2', notes: '' });
      data.save(CARDS_KIND.payload).subscribe({ error: () => undefined });
      h.http.expectOne((r) => r.method === 'PUT').flush(null, { status: 500, statusText: 'x' });
      expect(h.error).not.toHaveBeenCalled();
      h.noGet();
    });

    it('категория фиксируется на момент отправки: ответ после смены категории не меняет список другой', async () => {
      await h.load(ids(3));
      await h.click(h.button('Add Card'));
      h.dialogData<Data>().save(CARDS_KIND.payload).subscribe();
      const req = h.http.expectOne((r) => r.method === 'POST');
      expect(req.request.url).toBe('/api/cards/c1');
      await h.harness.navigateByUrl('/category/c2/cards');
      await h.settle();
      h.http.expectOne((r) => r.url === '/api/cards/c2').flush({ ...h.body([9]), totalAll: 1 });
      req.flush({ id: 'n', ...CARDS_KIND.payload });
      await h.settle();
      h.noGet();
      expect(h.labels).toHaveLength(1);
    });
  });
});
