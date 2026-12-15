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

  describe('POST /api/categories', () => {
    it('шлёт { name } и возвращает ответ', () => {
      let res: unknown;
      service.addCategory('Food').subscribe((r) => (res = r));
      const req = httpMock.expectOne(API);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ name: 'Food' });
      req.flush({ id: 'c1', name: 'Food' });
      expect(res).toEqual({ id: 'c1', name: 'Food' });
    });

    it('ошибка доходит до подписчика (не проглатывается)', () => {
      let status = 0;
      service.addCategory('X').subscribe({ error: (e) => (status = e.status) });
      httpMock.expectOne(API).flush(null, FAIL);
      expect(status).toBe(500);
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
