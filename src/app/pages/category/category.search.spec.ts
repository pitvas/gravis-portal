import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { CategoryService } from '../../services/category';
import { NotifyService } from '../../services/notify';
import { SearchService } from '../../services/search';
import { Category } from './category';

const API = '/api/categories';
const ALL = { a: { name: 'Passport' }, b: { name: 'Food' }, c: { name: 'Passage' } };

describe('Category: поиск', () => {
  let fixture: ComponentFixture<Category>;
  let component: Category;
  let httpMock: HttpTestingController;
  let search: SearchService;

  const el = () => fixture.nativeElement as HTMLElement;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const status = () => el().querySelector('[role="status"]')!.textContent!.trim();
  const rows = () =>
    [...el().querySelectorAll('ul[role="list"] > li a span')].map((a) => a.textContent!.trim());
  const text = () => results().textContent!;
  const results = () => el().querySelector<HTMLElement>('div[tabindex="-1"]')!;
  const addButton = () =>
    [...el().querySelectorAll('button')].find((b) => b.textContent!.includes('Add Category'))!;
  const searchReq = (q: string) =>
    httpMock.expectOne((r) => r.url === API && r.params.get('q') === q);
  const resultsRow = () => el().querySelector<HTMLElement>('div.md\\:hidden');

  async function create(flushFull = true): Promise<void> {
    fixture = TestBed.createComponent(Category);
    component = fixture.componentInstance;
    fixture.detectChanges();
    if (flushFull) httpMock.expectOne(API).flush({ categories: ALL });
    await settle();
  }

  async function apply(q: string): Promise<void> {
    search.apply(q);
    await settle();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        {
          provide: MatDialog,
          useValue: { open: vi.fn(() => ({ afterClosed: () => of(true) })) },
        },
        { provide: NotifyService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    search = TestBed.inject(SearchService);
  });

  afterEach(() => httpMock.verify());

  it('вход на страницу задаёт область и сбрасывает прежний запрос', async () => {
    search.apply('stale');
    await create();
    expect(search.scope()).toBe('categories');
    expect(search.query()).toBe('');
    expect(rows()).toHaveLength(3);
  });

  it('быстрый ответ: спиннера нет, до ответа виден прежний список; live-текст сразу', async () => {
    await create();
    expect(status()).toBe('3 categories loaded');
    await apply('pass');
    expect(el().querySelector('mat-spinner')).toBeNull();
    expect(rows()).toHaveLength(3);
    expect(status()).toBe('Searching categories');

    searchReq('pass').flush({ categories: { a: ALL.a, c: ALL.c } });
    await settle();
    expect(el().querySelector('mat-spinner')).toBeNull();
    expect(rows()).toEqual(['Passport', 'Passage']);
    expect(status()).toBe('2 categories found');
  });

  describe('медленный ответ (спиннер не раньше 200 мс)', () => {
    beforeEach(() =>
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] }),
    );
    afterEach(() => vi.useRealTimers());

    it('до 200 мс прежний вид, после — спиннер «Searching categories…»; ответ его снимает', async () => {
      await create();
      await apply('pass');
      await vi.advanceTimersByTimeAsync(199);
      await settle();
      expect(el().querySelector('mat-spinner')).toBeNull();
      expect(rows()).toHaveLength(3);

      await vi.advanceTimersByTimeAsync(1);
      await settle();
      expect(el().querySelector('mat-spinner')).not.toBeNull();
      expect(text()).toContain('Searching categories…');
      expect(status()).toBe('Searching categories');

      searchReq('pass').flush({ categories: { a: ALL.a } });
      await settle();
      expect(el().querySelector('mat-spinner')).toBeNull();
      expect(rows()).toEqual(['Passport']);
    });

    it('старая плашка «ничего не найдено» держится до ответа и не показывает новый запрос', async () => {
      await create();
      await apply('zzz');
      await vi.advanceTimersByTimeAsync(0);
      searchReq('zzz').flush({ categories: {} });
      await settle();
      expect(text()).toContain('No categories match "zzz"');

      await apply('yyy');
      await vi.advanceTimersByTimeAsync(150);
      await settle();
      expect(text()).toContain('No categories match "zzz"');
      expect(text()).not.toContain('yyy');
      expect(status()).toBe('Searching categories');

      searchReq('yyy').flush({ categories: {} });
      await settle();
      expect(text()).toContain('No categories match "yyy"');
    });

    it('очистка до 200 мс: список прежний, спиннер не появится, запрос отменён', async () => {
      await create();
      await apply('pass');
      const req = searchReq('pass');
      search.clear();
      await settle();
      await vi.advanceTimersByTimeAsync(500);
      await settle();
      expect(req.cancelled).toBe(true);
      expect(el().querySelector('mat-spinner')).toBeNull();
      expect(rows()).toHaveLength(3);
      expect(status()).toBe('3 categories loaded');
    });

    it('уход со страницы до 200 мс отменяет запрос и таймер', async () => {
      await create();
      await apply('pass');
      const req = searchReq('pass');
      fixture.destroy();
      await vi.advanceTimersByTimeAsync(500);
      expect(req.cancelled).toBe(true);
      expect(TestBed.inject(CategoryService).isSearching()).toBe(false);
    });

    it('одинаковый итог дважды подряд: между ними «Searching»', async () => {
      await create();
      await apply('port');
      searchReq('port').flush({ categories: { a: ALL.a } });
      await settle();
      expect(status()).toBe('1 category found');
      await apply('porta');
      expect(status()).toBe('Searching categories');
      searchReq('porta').flush({ categories: { a: ALL.a } });
      await settle();
      expect(status()).toBe('1 category found');
    });

    it('Retry, пока в пути новый запрос, его не отменяет: в списке то же, что в поле', async () => {
      await create();
      await apply('bad');
      searchReq('bad').flush(null, { status: 500, statusText: 'x' });
      await settle();
      await apply('next');
      await vi.advanceTimersByTimeAsync(50);
      const next = httpMock.expectOne((r) => r.params.get('q') === 'next');
      // Плашка ещё показывает ошибку по «bad», но в поле уже «next».
      component.onRetry();
      expect(next.cancelled).toBe(false);
      httpMock.expectNone((r) => r.params.get('q') === 'bad');
      next.flush({ categories: { a: ALL.a } });
      await settle();
      expect(rows()).toEqual(['Passport']);
    });
  });

  it('один найденный: «1 category found»', async () => {
    await create();
    await apply('port');
    searchReq('port').flush({ categories: { a: ALL.a } });
    await settle();
    expect(status()).toBe('1 category found');
  });

  it('ничего не найдено: плашка No categories match "…", без кнопки, не «No categories yet»', async () => {
    await create();
    await apply('zzz');
    searchReq('zzz').flush({ categories: {} });
    await settle();
    expect(text()).toContain('No categories match "zzz"');
    expect(text()).not.toContain('No categories yet');
    expect(results().querySelector('button')).toBeNull();
    expect(status()).toBe('No categories found');
    // Add доступна: полный список загружен.
    expect(addButton().disabled).toBe(false);
  });

  it('запрос в плашке переносится, а не распирает строку', async () => {
    await create();
    await apply('x'.repeat(100));
    searchReq('x'.repeat(100)).flush({ categories: {} });
    await settle();
    const p = results().querySelector('p')!;
    expect(p.className).toContain('break-words');
    expect(p.className).toContain('[overflow-wrap:anywhere]');
  });

  it('ошибка поиска: сообщение, Retry повторяет тот же запрос и переносит фокус на #results', async () => {
    await create();
    await apply('pass');
    searchReq('pass').flush(null, { status: 500, statusText: 'x' });
    await settle();
    expect(text()).toContain("Couldn't search categories. Check your connection and try again.");
    expect(status()).toBe('Could not search categories');

    document.body.appendChild(el());
    el().querySelector<HTMLButtonElement>('button[mat-flat-button]')!.click();
    await settle();
    expect(document.activeElement).toBe(results());
    searchReq('pass').flush({ categories: { a: ALL.a } });
    await settle();
    expect(rows()).toEqual(['Passport']);
    el().remove();
  });

  it('очистка возвращает полный список без запроса и сообщает «N categories loaded»', async () => {
    await create();
    await apply('pass');
    searchReq('pass').flush({ categories: { a: ALL.a } });
    await settle();

    search.clear();
    await settle();

    expect(rows()).toHaveLength(3);
    expect(status()).toBe('3 categories loaded');
    httpMock.expectNone((r) => r.params.has('q'));
  });

  it('ответ после очистки игнорируется', async () => {
    await create();
    await apply('pass');
    const req = searchReq('pass');
    search.clear();
    await settle();
    expect(req.cancelled).toBe(true);
    expect(rows()).toHaveLength(3);
  });

  it('уход со страницы отменяет идущий поиск', async () => {
    await create();
    await apply('pass');
    const req = searchReq('pass');
    fixture.destroy();
    expect(req.cancelled).toBe(true);
    expect(TestBed.inject(CategoryService).isSearching()).toBe(false);
  });

  it('поиск, начатый до загрузки полного списка: найденное показано, Add ждёт полный список', async () => {
    await create(false);
    const full = httpMock.expectOne(API);
    await apply('pass');
    expect(addButton().disabled).toBe(true);
    searchReq('pass').flush({ categories: { a: ALL.a } });
    await settle();
    expect(rows()).toEqual(['Passport']);
    expect(addButton().disabled).toBe(true);

    full.flush({ categories: ALL });
    await settle();
    expect(rows()).toEqual(['Passport']);
    expect(addButton().disabled).toBe(false);
  });

  it('Add при активном запросе не зависит от поиска (ни на спиннере, ни на ошибке)', async () => {
    await create();
    await apply('pass');
    expect(addButton().disabled).toBe(false);
    searchReq('pass').flush(null, { status: 500, statusText: 'x' });
    await settle();
    expect(addButton().disabled).toBe(false);
  });

  it('добавленная категория не появляется в найденном, видна после очистки', async () => {
    await create();
    await apply('pass');
    searchReq('pass').flush({ categories: { a: ALL.a } });
    await settle();

    TestBed.inject(CategoryService).addCategoryToState('n', 'Passenger');
    await settle();
    expect(rows()).toEqual(['Passport']);

    search.clear();
    await settle();
    expect(rows()).toContain('Passenger');
  });

  it('удаление найденной записи убирает её сразу и ставит фокус на #results, если выдача опустела', async () => {
    await create();
    await apply('port');
    searchReq('port').flush({ categories: { a: ALL.a } });
    await settle();

    document.body.appendChild(el());
    component.onDeleteCategory('a', 'Passport');
    httpMock.expectOne(`${API}/a`).flush({ success: true });
    await settle();
    expect(rows()).toEqual([]);
    expect(text()).toContain('No categories match "port"');
    expect(document.activeElement).toBe(results());
    el().remove();
  });

  describe('строка Results for (< 768 px)', () => {
    it('нет без запроса; при запросе — md:hidden, запрос в кавычках, остаётся при ошибке', async () => {
      await create();
      expect(resultsRow()).toBeNull();

      await apply('pass');
      const row = resultsRow()!;
      expect(row.textContent).toContain('Results for "pass"');
      expect(row.className).toContain('md:hidden');
      searchReq('pass').flush(null, { status: 500, statusText: 'x' });
      await settle();
      expect(resultsRow()).not.toBeNull();
    });

    it('«Clear» очищает запрос и переносит фокус на #results', async () => {
      await create();
      await apply('pass');
      searchReq('pass').flush({ categories: { a: ALL.a } });
      await settle();

      document.body.appendChild(el());
      const clear = resultsRow()!.querySelector<HTMLButtonElement>('button')!;
      expect(clear.getAttribute('aria-label')).toBe('Clear search');
      clear.click();
      await settle();

      expect(search.query()).toBe('');
      expect(resultsRow()).toBeNull();
      expect(rows()).toHaveLength(3);
      expect(document.activeElement).toBe(results());
      el().remove();
    });

    it('длинный запрос без пробелов переносится (нет горизонтального скролла на 320 px)', async () => {
      await create();
      await apply('x'.repeat(100));
      searchReq('x'.repeat(100)).flush({ categories: {} });
      await settle();
      const p = resultsRow()!.querySelector('p')!;
      expect(p.className).toContain('[overflow-wrap:anywhere]');
      expect(p.className).toContain('min-w-0');
    });
  });

  it('live-регион: добавление и удаление при поиске его не меняют', async () => {
    await create();
    await apply('pass');
    searchReq('pass').flush({ categories: { a: ALL.a, c: ALL.c } });
    await settle();
    TestBed.inject(CategoryService).removeCategoryFromState('a');
    await settle();
    expect(status()).toBe('2 categories found');
  });

  describe('конвейеры чтения', () => {
    const FAIL = { status: 500, statusText: 'x' };

    it('ответ старого запроса после нового не меняет список', async () => {
      await create();
      await apply('a');
      const first = httpMock.expectOne((r) => r.params.get('q') === 'a');
      await apply('ab');
      searchReq('ab').flush({ categories: { c: ALL.c } });
      await settle();
      expect(first.cancelled).toBe(true);
      expect(rows()).toEqual(['Passage']);
    });

    it('Retry, пока запрос списка идёт: прежний отменён, список от последнего ответа', async () => {
      await create(false);
      httpMock.expectOne(API).flush(null, FAIL);
      await settle();

      component.onRetry();
      const first = httpMock.expectOne(API);
      component.onRetry();
      const second = httpMock.expectOne(API);
      expect(first.cancelled).toBe(true);

      second.flush({ categories: { a: ALL.a } });
      await settle();
      expect(rows()).toEqual(['Passport']);
    });

    it('уход со страницы отменяет запрос списка, новый заход грузит заново', async () => {
      await create(false);
      const req = httpMock.expectOne(API);
      fixture.destroy();
      expect(req.cancelled).toBe(true);

      await create();
      expect(rows()).toHaveLength(3);
    });

    it('после ошибки списка Retry шлёт новый запрос, и поиск потом работает', async () => {
      await create(false);
      httpMock.expectOne(API).flush(null, FAIL);
      await settle();
      expect(status()).toBe('Could not load categories');

      component.onRetry();
      httpMock.expectOne(API).flush({ categories: ALL });
      await settle();
      expect(rows()).toHaveLength(3);

      await apply('pass');
      searchReq('pass').flush({ categories: { a: ALL.a } });
      await settle();
      expect(rows()).toEqual(['Passport']);
    });

    it('после ошибки поиска Retry шлёт новый запрос, и следующие запросы работают', async () => {
      await create();
      await apply('pass');
      searchReq('pass').flush(null, FAIL);
      await settle();

      component.onRetry();
      searchReq('pass').flush(null, FAIL);
      await settle();
      expect(status()).toBe('Could not search categories');

      await apply('food');
      searchReq('food').flush({ categories: { b: ALL.b } });
      await settle();
      expect(rows()).toEqual(['Food']);
      expect(status()).toBe('1 category found');
    });

    it('Retry списка не отменяет идущий поиск', async () => {
      await create(false);
      httpMock.expectOne(API).flush(null, FAIL);
      await settle();
      await apply('pass');
      const searchRequest = searchReq('pass');

      component.onRetry();
      const list = httpMock.expectOne(API);
      expect(searchRequest.cancelled).toBe(false);

      list.flush({ categories: ALL });
      searchRequest.flush({ categories: { a: ALL.a } });
      await settle();
      expect(rows()).toEqual(['Passport']);
    });

    it('новый запрос поиска не отменяет идущую загрузку списка', async () => {
      await create(false);
      const list = httpMock.expectOne(API);
      await apply('pass');
      const searchRequest = searchReq('pass');
      expect(list.cancelled).toBe(false);

      list.flush({ categories: ALL });
      searchRequest.flush({ categories: { a: ALL.a } });
      await settle();
      expect(rows()).toEqual(['Passport']);
    });
  });
});
