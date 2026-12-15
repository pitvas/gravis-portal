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

      service.loadCategories();
      expect(service.isLoading()).toBe(true);

      const req = httpMock.expectOne(API);
      expect(req.request.method).toBe('GET');
      req.flush({ categories: { c1: { name: 'Food' }, c2: { name: 'Travel' } } });

      expect(service.isLoading()).toBe(false);
      expect(service.hasError()).toBe(false);
      expect(service.categories()).toEqual({ c1: { name: 'Food' }, c2: { name: 'Travel' } });
    });

    it('пустой ответ — loaded с пустым списком (честное empty-состояние)', () => {
      service.loadCategories();
      httpMock.expectOne(API).flush({ categories: {} });
      expect(service.categories()).toEqual({});
      expect(service.isLoading()).toBe(false);
      expect(service.hasError()).toBe(false);
    });

    it('ошибка: loading -> error, список очищается (не остаётся прошлый)', () => {
      service.loadCategories();
      httpMock.expectOne(API).flush({ categories: { c1: { name: 'Food' } } });

      service.loadCategories();
      httpMock.expectOne(API).flush(null, FAIL);

      expect(service.hasError()).toBe(true);
      expect(service.isLoading()).toBe(false);
      expect(service.categories()).toEqual({});
    });

    it('Retry: повторный вызов после ошибки снова делает GET и снимает error', () => {
      service.loadCategories();
      httpMock.expectOne(API).flush(null, FAIL);
      expect(service.hasError()).toBe(true);

      service.loadCategories();
      expect(service.hasError()).toBe(false);
      expect(service.isLoading()).toBe(true);
      httpMock.expectOne(API).flush({ categories: { c1: { name: 'A' } } });
      expect(service.categories()).toEqual({ c1: { name: 'A' } });
    });

    it('устаревший ответ (latestRequestId): поздно упавший старый запрос не затирает свежий список', () => {
      service.loadCategories();
      const [stale] = httpMock.match(API);
      service.loadCategories();
      const fresh = httpMock.expectOne(API);

      fresh.flush({ categories: { c1: { name: 'New' } } });
      stale.flush(null, FAIL);

      expect(service.hasError()).toBe(false);
      expect(service.categories()).toEqual({ c1: { name: 'New' } });
    });

    it('устаревший УСПЕШНЫЙ ответ тоже игнорируется', () => {
      service.loadCategories();
      const [stale] = httpMock.match(API);
      service.loadCategories();
      const fresh = httpMock.expectOne(API);

      fresh.flush({ categories: { c1: { name: 'New' } } });
      stale.flush({ categories: { old: { name: 'Old' } } });

      expect(service.categories()).toEqual({ c1: { name: 'New' } });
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
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting()],
    });
    service = TestBed.inject(CategoryService);
    httpMock = TestBed.inject(HttpTestingController);
    service.loadCategories();
    httpMock
      .expectOne(API)
      .flush({ categories: { c1: { name: 'Passport' }, c2: { name: 'Food' } } });
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
  });

  it('шлёт один GET с q; найденное лежит отдельно, полный список не тронут', () => {
    service.search('pass');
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
    service.search('c++ & a#b');
    const req = searchReq('c++ & a#b');
    // Сервер читает адрес как есть: + обязан быть %2B, иначе станет пробелом.
    expect(req.request.urlWithParams).toBe(`${API}?q=c%2B%2B%20%26%20a%23b`);
    req.flush({ categories: {} });
  });

  it('пустой ответ — loaded с пустым найденным', () => {
    service.search('zzz');
    searchReq('zzz').flush({ categories: {} });
    expect(service.found()).toEqual({});
    expect(service.shownLoading()).toBe(false);
    expect(service.shownError()).toBe(false);
    expect(service.shown()).toEqual({});
  });

  it('ответ старого запроса после нового не меняет список', () => {
    service.search('a');
    const first = httpMock.expectOne((r) => r.params.get('q') === 'a');
    service.search('ab');
    const second = searchReq('ab');
    second.flush({ categories: { c2: { name: 'Abc' } } });
    // Прежний запрос отменён отпиской, но даже «прилетевший» ответ игнорируется.
    expect(first.cancelled).toBe(true);
    expect(service.found()).toEqual({ c2: { name: 'Abc' } });
  });

  it('очистка возвращает полный список без запроса к API и игнорирует поздний ответ', () => {
    service.search('pass');
    const req = searchReq('pass');
    service.search('');

    expect(service.isSearching()).toBe(false);
    expect(service.shown()).toBe(service.categories());
    expect(req.cancelled).toBe(true);
    httpMock.expectNone((r) => r.params.has('q'));
  });

  it('ошибка поиска: shownError, найденное пусто; полный список цел', () => {
    service.search('pass');
    searchReq('pass').flush(null, FAIL);
    expect(service.shownError()).toBe(true);
    expect(service.hasError()).toBe(false);
    expect(Object.keys(service.categories())).toHaveLength(2);
  });

  it('Retry повторяет тот же запрос', () => {
    service.search('pass');
    searchReq('pass').flush(null, FAIL);
    service.retrySearch();
    expect(service.searchPending()).toBe(true);
    searchReq('pass').flush({ categories: FOUND });
    expect(service.found()).toEqual(FOUND);
  });

  it('поиск, начатый до загрузки полного списка, не мешает ему и наоборот', () => {
    service.loadCategories();
    const full = httpMock.expectOne(API);
    service.search('pass');
    searchReq('pass').flush({ categories: FOUND });
    expect(service.shownLoading()).toBe(false);

    full.flush({ categories: { c1: { name: 'Passport' }, c3: { name: 'New' } } });
    expect(service.found()).toEqual(FOUND);
    expect(Object.keys(service.categories())).toEqual(['c1', 'c3']);
  });

  it('добавление пишет только в полный список', () => {
    service.search('pass');
    searchReq('pass').flush({ categories: FOUND });
    service.addCategoryToState('c9', 'Passenger');
    expect(service.categories()['c9']).toEqual({ name: 'Passenger' });
    expect(service.found()['c9']).toBeUndefined();
  });

  it('правка обновляет оба списка и не добавляет запись в найденное', () => {
    service.search('pass');
    searchReq('pass').flush({ categories: FOUND });
    service.updateCategoryInState('c1', 'Visa');
    service.updateCategoryInState('c2', 'Drinks');
    expect(service.found()).toEqual({ c1: { name: 'Visa' } });
    expect(service.categories()['c1']).toEqual({ name: 'Visa' });
    expect(service.categories()['c2']).toEqual({ name: 'Drinks' });
  });

  it('удаление убирает запись из обоих списков', () => {
    service.search('pass');
    searchReq('pass').flush({ categories: FOUND });
    service.removeCategoryFromState('c1');
    expect(service.found()).toEqual({});
    expect(service.categories()['c1']).toBeUndefined();
  });
});
