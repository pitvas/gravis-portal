import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { CategoryService } from './category';

const API = 'http://localhost:3000/api/categories';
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
