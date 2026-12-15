import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { CategoryService } from './category';

const API = '/api/categories';
const FAIL = { status: 500, statusText: 'Server Error' };

describe('CategoryService', () => {
  let service: CategoryService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting()],
    });
    service = TestBed.inject(CategoryService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  describe('loadCategories (GET /api/categories)', () => {
    it('LoadStatus: idle -> loading -> loaded, список кладётся в стор', () => {
      expect(service.isLoading()).toBe(false);
      expect(service.hasError()).toBe(false);

      service.loadCategories().subscribe();
      expect(service.isLoading()).toBe(true);

      const req = httpMock.expectOne(API);
      expect(req.request.method).toBe('GET');
      req.flush({ categories: { c1: { name: 'Food' }, c2: { name: 'Travel' } } });

      expect(service.isLoading()).toBe(false);
      expect(service.hasError()).toBe(false);
      expect(service.categories()).toEqual({ c1: { name: 'Food' }, c2: { name: 'Travel' } });
    });

    it('пустой ответ — loaded с пустым списком (честное empty-состояние)', () => {
      service.loadCategories().subscribe();
      httpMock.expectOne(API).flush({ categories: {} });
      expect(service.categories()).toEqual({});
      expect(service.isLoading()).toBe(false);
      expect(service.hasError()).toBe(false);
    });

    it('ошибка: loading -> error, список очищается (не остаётся прошлый)', () => {
      service.loadCategories().subscribe();
      httpMock.expectOne(API).flush({ categories: { c1: { name: 'Food' } } });

      service.loadCategories().subscribe();
      httpMock.expectOne(API).flush(null, FAIL);

      expect(service.hasError()).toBe(true);
      expect(service.isLoading()).toBe(false);
      expect(service.categories()).toEqual({});
    });

    it('Retry: повторный вызов после ошибки снова делает GET и снимает error', () => {
      service.loadCategories().subscribe();
      httpMock.expectOne(API).flush(null, FAIL);
      expect(service.hasError()).toBe(true);

      service.loadCategories().subscribe();
      expect(service.hasError()).toBe(false);
      expect(service.isLoading()).toBe(true);
      httpMock.expectOne(API).flush({ categories: { c1: { name: 'A' } } });
      expect(service.categories()).toEqual({ c1: { name: 'A' } });
    });

    it('отписка отменяет запрос (switchMap страницы опирается на это)', () => {
      const sub = service.loadCategories().subscribe();
      const req = httpMock.expectOne(API);
      sub.unsubscribe();
      expect(req.cancelled).toBe(true);
    });
  });

  describe('POST /api/categories', () => {
    it('шлёт { name } и возвращает ответ; стор сам не меняется', () => {
      let res: unknown;
      service.addCategory('Food').subscribe((r) => (res = r));
      const req = httpMock.expectOne(API);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ name: 'Food' });
      req.flush({ id: 'c1', name: 'Food' });

      expect(res).toEqual({ id: 'c1', name: 'Food' });
      expect(service.categories()).toEqual({});
    });

    it('ошибка доходит до подписчика (не проглатывается), стор не меняется', () => {
      service.categories.set({ c1: { name: 'A' } });
      let status = 0;
      service.addCategory('X').subscribe({ error: (e) => (status = e.status) });
      httpMock.expectOne(API).flush(null, FAIL);

      expect(status).toBe(500);
      expect(service.categories()).toEqual({ c1: { name: 'A' } });
    });

    it('addCategoryToState добавляет { [id]: { name } } без перезагрузки списка', () => {
      service.categories.set({ c1: { name: 'A' } });
      service.addCategoryToState('c2', 'B');
      expect(service.categories()).toEqual({ c1: { name: 'A' }, c2: { name: 'B' } });
    });
  });

  describe('PUT /api/categories/:id', () => {
    it('шлёт { name } на нужный URL', () => {
      service.updateCategory('c1', 'New').subscribe();
      const req = httpMock.expectOne(`${API}/c1`);
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ name: 'New' });
      req.flush({ id: 'c1', name: 'New' });
    });

    it('updateCategoryInState меняет имя только у нужной категории', () => {
      service.categories.set({ c1: { name: 'A' }, c2: { name: 'B' } });
      service.updateCategoryInState('c1', 'A2');
      expect(service.categories()).toEqual({ c1: { name: 'A2' }, c2: { name: 'B' } });
    });

    it('ошибка PUT доходит до подписчика', () => {
      let status = 0;
      service.updateCategory('c1', 'x').subscribe({ error: (e) => (status = e.status) });
      httpMock.expectOne(`${API}/c1`).flush(null, { status: 404, statusText: 'Not Found' });
      expect(status).toBe(404);
    });
  });

  describe('DELETE /api/categories/:id', () => {
    it('DELETE на нужный URL без тела', () => {
      service.deleteCategory('c1').subscribe();
      const req = httpMock.expectOne(`${API}/c1`);
      expect(req.request.method).toBe('DELETE');
      req.flush({ success: true });
    });

    it('removeCategoryFromState убирает категорию, остальные не трогает', () => {
      service.categories.set({ c1: { name: 'A' }, c2: { name: 'B' } });
      service.removeCategoryFromState('c1');
      expect(service.categories()).toEqual({ c2: { name: 'B' } });
    });

    it('removeCategoryFromState несуществующего id — no-op', () => {
      service.categories.set({ c1: { name: 'A' } });
      service.removeCategoryFromState('nope');
      expect(service.categories()).toEqual({ c1: { name: 'A' } });
    });

    it('мутации стора иммутабельны (новый объект, не правка на месте)', () => {
      const before = { c1: { name: 'A' } };
      service.categories.set(before);
      service.addCategoryToState('c2', 'B');
      expect(service.categories()).not.toBe(before);
      expect(before).toEqual({ c1: { name: 'A' } });
    });
  });
});

describe('CategoryService: поиск (GET /api/categories?q=)', () => {
  let service: CategoryService;
  let httpMock: HttpTestingController;

  const FOUND = { c1: { name: 'Passport' } };
  const searchReq = (q: string) =>
    httpMock.expectOne((r) => r.url === API && r.params.get('q') === q);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting()],
    });
    service = TestBed.inject(CategoryService);
    httpMock = TestBed.inject(HttpTestingController);
    service.loadCategories().subscribe();
    httpMock
      .expectOne(API)
      .flush({ categories: { c1: { name: 'Passport' }, c2: { name: 'Food' } } });
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
  });

  it('шлёт один GET с q; найденное лежит отдельно, полный список не тронут', () => {
    service.search('pass').subscribe();
    // До 200 мс экран прежний (запрос не зафиксирован), но «в пути» известно сразу.
    expect(service.searchPending()).toBe(true);
    expect(service.isSearching()).toBe(false);
    expect(service.shownLoading()).toBe(false);
    vi.advanceTimersByTime(200);
    expect(service.shownLoading()).toBe(true);
    // Полный список при этом не «загружается»: Add и Play от поиска не зависят.
    expect(service.isLoading()).toBe(false);
    searchReq('pass').flush({ categories: FOUND });
    expect(service.searchPending()).toBe(false);

    expect(service.found()).toEqual(FOUND);
    expect(service.shown()).toEqual(FOUND);
    expect(Object.keys(service.categories())).toHaveLength(2);
    expect(service.shownLoading()).toBe(false);
  });

  it('спецсимволы &, + и # доходят до API без искажений', () => {
    service.search('c++ & a#b').subscribe();
    const req = searchReq('c++ & a#b');
    // Сервер читает адрес как есть: + обязан быть %2B, иначе станет пробелом.
    expect(req.request.urlWithParams).toBe(`${API}?q=c%2B%2B%20%26%20a%23b`);
    req.flush({ categories: {} });
  });

  it('пустой ответ — loaded с пустым найденным', () => {
    service.search('zzz').subscribe();
    searchReq('zzz').flush({ categories: {} });
    expect(service.found()).toEqual({});
    expect(service.shownLoading()).toBe(false);
    expect(service.shownError()).toBe(false);
    expect(service.shown()).toEqual({});
  });

  it('отписка отменяет запрос и не оставляет pending и спиннера', () => {
    const sub = service.search('pass').subscribe();
    const req = searchReq('pass');
    expect(service.searchPending()).toBe(true);
    sub.unsubscribe();
    vi.advanceTimersByTime(500);

    expect(req.cancelled).toBe(true);
    expect(service.searchPending()).toBe(false);
    expect(service.isSearching()).toBe(false);
    expect(service.shownLoading()).toBe(false);
  });

  it('пустой запрос — очистка: полный список без запроса к API', () => {
    service.search('pass').subscribe();
    searchReq('pass').flush({ categories: FOUND });
    service.search('').subscribe();

    expect(service.isSearching()).toBe(false);
    expect(service.shown()).toBe(service.categories());
    httpMock.expectNone((r) => r.params.has('q'));
  });

  it('resetSearch сбрасывает найденное и запрос', () => {
    service.search('pass').subscribe();
    searchReq('pass').flush({ categories: FOUND });
    service.resetSearch();
    expect(service.isSearching()).toBe(false);
    expect(service.found()).toEqual({});
  });

  it('ошибка поиска: shownError, найденное пусто; полный список цел', () => {
    service.search('pass').subscribe();
    searchReq('pass').flush(null, FAIL);
    expect(service.shownError()).toBe(true);
    expect(service.hasError()).toBe(false);
    expect(Object.keys(service.categories())).toHaveLength(2);
  });

  it('после ошибки новый запрос уходит и отвечает как обычно', () => {
    service.search('pass').subscribe();
    searchReq('pass').flush(null, FAIL);
    service.search('pass').subscribe();
    expect(service.searchPending()).toBe(true);
    searchReq('pass').flush({ categories: FOUND });
    expect(service.found()).toEqual(FOUND);
    expect(service.shownError()).toBe(false);
  });

  it('поиск, начатый до загрузки полного списка, не мешает ему и наоборот', () => {
    service.loadCategories().subscribe();
    const full = httpMock.expectOne(API);
    service.search('pass').subscribe();
    searchReq('pass').flush({ categories: FOUND });
    expect(service.shownLoading()).toBe(false);

    full.flush({ categories: { c1: { name: 'Passport' }, c3: { name: 'New' } } });
    expect(service.found()).toEqual(FOUND);
    expect(Object.keys(service.categories())).toEqual(['c1', 'c3']);
  });

  it('добавление пишет только в полный список', () => {
    service.search('pass').subscribe();
    searchReq('pass').flush({ categories: FOUND });
    service.addCategoryToState('c9', 'Passenger');
    expect(service.categories()['c9']).toEqual({ name: 'Passenger' });
    expect(service.found()['c9']).toBeUndefined();
  });

  it('правка обновляет оба списка и не добавляет запись в найденное', () => {
    service.search('pass').subscribe();
    searchReq('pass').flush({ categories: FOUND });
    service.updateCategoryInState('c1', 'Visa');
    service.updateCategoryInState('c2', 'Drinks');
    expect(service.found()).toEqual({ c1: { name: 'Visa' } });
    expect(service.categories()['c1']).toEqual({ name: 'Visa' });
    expect(service.categories()['c2']).toEqual({ name: 'Drinks' });
  });

  it('удаление убирает запись из обоих списков', () => {
    service.search('pass').subscribe();
    searchReq('pass').flush({ categories: FOUND });
    service.removeCategoryFromState('c1');
    expect(service.found()).toEqual({});
    expect(service.categories()['c1']).toBeUndefined();
  });

  describe('loadPage (список со страницами)', () => {
    const request = (over = {}) => ({
      page: 1,
      sort: 'newest' as const,
      query: '',
      reason: 'load' as const,
      ...over,
    });
    const answer = { items: [{ id: 'c1', name: 'Food' }], page: 1, limit: 12, total: 1 };

    it('GET с page, limit=12 и sort; q нет, пока запрос пуст', () => {
      service.loadPage(request({ page: 3, sort: 'title-asc' })).subscribe();
      const req = httpMock.expectOne((r) => r.url === API);
      expect(req.request.method).toBe('GET');
      expect(req.request.params.get('page')).toBe('3');
      expect(req.request.params.get('limit')).toBe('12');
      expect(req.request.params.get('sort')).toBe('title-asc');
      expect(req.request.params.has('q')).toBe(false);
      req.flush(answer);
      expect(service.list.items()).toEqual(answer.items);
      expect(service.list.total()).toBe(1);
    });

    it('q со спецсимволами уходит параметром и кодируется', () => {
      service.loadPage(request({ query: 'a&b+c#d' })).subscribe();
      const req = httpMock.expectOne((r) => r.url === API);
      expect(req.request.params.get('q')).toBe('a&b+c#d');
      expect(req.request.urlWithParams).toContain('q=a%26b%2Bc%23d');
      req.flush(answer);
      expect(service.list.query()).toBe('a&b+c#d');
    });

    it('новый запрос отменяет прежний GET (switchMap страницы)', () => {
      const sub = service.loadPage(request()).subscribe();
      const first = httpMock.expectOne((r) => r.url === API);
      sub.unsubscribe();
      expect(first.cancelled).toBe(true);
      expect(service.list.pending()).toBeNull();
    });

    it('ошибка: статус error, повтор снова шлёт GET', () => {
      service.loadPage(request()).subscribe();
      httpMock.expectOne((r) => r.url === API).flush(null, FAIL);
      expect(service.list.failed()).toBe(true);
      service.loadPage(request()).subscribe();
      httpMock.expectOne((r) => r.url === API).flush(answer);
      expect(service.list.failed()).toBe(false);
    });
  });

  describe('changed$ (успешная запись)', () => {
    let seen: unknown[];
    beforeEach(() => {
      seen = [];
      service.changed$.subscribe((c) => seen.push(c));
    });

    it('add, edit и delete — после успешного ответа, с id', () => {
      service.addCategory('Food').subscribe();
      httpMock.expectOne(API).flush({ id: 'c1', name: 'Food' });
      service.updateCategory('c1', 'Meal').subscribe();
      httpMock.expectOne(`${API}/c1`).flush({ id: 'c1', name: 'Meal' });
      service.deleteCategory('c1').subscribe();
      httpMock.expectOne(`${API}/c1`).flush({ success: true });
      expect(seen).toEqual([
        { kind: 'add', id: 'c1' },
        { kind: 'edit', id: 'c1' },
        { kind: 'delete', id: 'c1' },
      ]);
    });

    it('ошибка записи сигнала не даёт', () => {
      service.addCategory('Food').subscribe({ error: () => undefined });
      httpMock.expectOne(API).flush(null, FAIL);
      service.updateCategory('c1', 'x').subscribe({ error: () => undefined });
      httpMock.expectOne(`${API}/c1`).flush(null, FAIL);
      service.deleteCategory('c1').subscribe({ error: () => undefined });
      httpMock.expectOne(`${API}/c1`).flush(null, FAIL);
      expect(seen).toEqual([]);
    });

    it('сигнал не зависит от подписчика операции: ответ после отписки страницы его не теряет', () => {
      // Отписка подписчика отменяет запрос (cancelled), но тот, кто продолжает его, получает сигнал.
      const sub = service.addCategory('Food').subscribe();
      const req = httpMock.expectOne(API);
      expect(req.cancelled).toBe(false);
      req.flush({ id: 'c2', name: 'Food' });
      sub.unsubscribe();
      expect(seen).toEqual([{ kind: 'add', id: 'c2' }]);
    });
  });
});
