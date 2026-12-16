import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Card, CardsService } from './cards';

const API = '/api/cards';
const FAIL = { status: 500, statusText: 'Server Error' };
const A: Card = { title: 'A', definition: 'defA', notes: '' };
const B: Card = { title: 'B', definition: 'defB', notes: 'nB' };

describe('CardsService', () => {
  let service: CardsService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting()],
    });
    service = TestBed.inject(CardsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  describe('POST /api/cards/:categoryId', () => {
    it('шлёт { title, definition, notes } и возвращает карточку с id', () => {
      let res: unknown;
      service.addCard('cat1', A).subscribe((r) => (res = r));
      const req = httpMock.expectOne(`${API}/cat1`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(A);
      req.flush({ id: 'k1', ...A });
      expect(res).toEqual({ id: 'k1', ...A });
    });

    it('ошибка доходит до подписчика', () => {
      let status = 0;
      service.addCard('cat1', A).subscribe({ error: (e) => (status = e.status) });
      httpMock.expectOne(`${API}/cat1`).flush(null, FAIL);
      expect(status).toBe(500);
    });
  });

  describe('PUT /api/cards/:categoryId/:cardId', () => {
    it('шлёт тело карточки на нужный URL', () => {
      service.updateCard('cat1', 'k1', B).subscribe();
      const req = httpMock.expectOne(`${API}/cat1/k1`);
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual(B);
      req.flush({ id: 'k1', ...B });
    });
  });

  describe('DELETE /api/cards/:categoryId/:cardId', () => {
    it('DELETE на нужный URL', () => {
      service.deleteCard('cat1', 'k1').subscribe();
      const req = httpMock.expectOne(`${API}/cat1/k1`);
      expect(req.request.method).toBe('DELETE');
      req.flush({ success: true });
    });

    it('ошибка DELETE доходит до подписчика (страница покажет «Failed to delete card»)', () => {
      let status = 0;
      service.deleteCard('cat1', 'k1').subscribe({ error: (e) => (status = e.status) });
      httpMock.expectOne(`${API}/cat1/k1`).flush(null, FAIL);
      expect(status).toBe(500);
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
    const answer = (over = {}) => ({
      items: [{ id: 'k1', ...A }],
      page: 1,
      limit: 12,
      total: 1,
      totalAll: 15,
      ...over,
    });
    const get = (cat: string) => httpMock.expectOne((r) => r.url === `${API}/${cat}`);

    it('GET с page, limit=12, sort и q (только непустой); totalAll из ответа', () => {
      service
        .loadPage('cat1', request({ page: 2, sort: 'title-desc', query: 'a&b+c#d' }))
        .subscribe();
      const req = get('cat1');
      expect(req.request.params.get('page')).toBe('2');
      expect(req.request.params.get('limit')).toBe('12');
      expect(req.request.params.get('sort')).toBe('title-desc');
      expect(req.request.params.get('q')).toBe('a&b+c#d');
      req.flush(answer());
      expect(service.list.items().map((c) => c.id)).toEqual(['k1']);
      expect(service.totalAll()).toBe(15);
    });

    it('q нет в запросе, пока запрос пуст', () => {
      service.loadPage('cat1', request()).subscribe();
      const req = get('cat1');
      expect(req.request.params.has('q')).toBe(false);
      req.flush(answer());
    });

    it('totalAll не зависит от запроса: поиск его обновляет значением из ответа', () => {
      service.loadPage('cat1', request()).subscribe();
      get('cat1').flush(answer());
      service.loadPage('cat1', request({ query: 'x' })).subscribe();
      get('cat1').flush(answer({ total: 0, items: [], totalAll: 15 }));
      expect(service.totalAll()).toBe(15);
      expect(service.list.total()).toBe(0);
    });

    it('ошибка: totalAll прежний, повтор шлёт GET', () => {
      service.loadPage('cat1', request()).subscribe();
      get('cat1').flush(answer());
      service.loadPage('cat1', request({ page: 2 })).subscribe();
      get('cat1').flush(null, FAIL);
      expect(service.list.failed()).toBe(true);
      expect(service.totalAll()).toBe(15);
      service.loadPage('cat1', request({ page: 2 })).subscribe();
      get('cat1').flush(answer({ page: 2 }));
      expect(service.list.failed()).toBe(false);
    });

    it('смена категории обнуляет список и totalAll; повтор той же — нет', () => {
      service.loadPage('cat1', request()).subscribe();
      get('cat1').flush(answer());
      service.loadPage('cat1', request({ page: 2 })).subscribe();
      expect(service.totalAll()).toBe(15);
      expect(service.list.knownTotal()).toBe(1);
      get('cat1').flush(answer({ page: 2 }));

      service.loadPage('cat2', request()).subscribe();
      expect(service.totalAll()).toBeNull();
      expect(service.list.knownTotal()).toBeNull();
      expect(service.list.items()).toEqual([]);
      get('cat2').flush(answer({ totalAll: 3 }));
      expect(service.totalAll()).toBe(3);
    });

    it('новый запрос отменяет прежний GET', () => {
      const sub = service.loadPage('cat1', request()).subscribe();
      const req = get('cat1');
      sub.unsubscribe();
      expect(req.cancelled).toBe(true);
    });

    it('resetList: список и totalAll обнулены', () => {
      service.loadPage('cat1', request()).subscribe();
      get('cat1').flush(answer());
      service.resetList();
      expect(service.totalAll()).toBeNull();
      expect(service.list.status()).toBe('idle');
    });
  });

  describe('loadAllCards (все карточки для игры)', () => {
    it('GET без page и параметров, ответ — массив карточек', () => {
      let got: Card[] | undefined;
      service.loadAllCards('cat1').subscribe((c) => (got = c));
      const req = httpMock.expectOne(`${API}/cat1`);
      expect(req.request.params.keys()).toEqual([]);
      req.flush({ k1: A, k2: B });
      expect(got).toEqual([A, B]);
    });

    it('ошибку отдаёт наружу и ничего не хранит', () => {
      let failed = false;
      service.loadAllCards('cat1').subscribe({ error: () => (failed = true) });
      httpMock.expectOne(`${API}/cat1`).flush(null, FAIL);
      expect(failed).toBe(true);
      expect(service.list.status()).toBe('idle');
      expect(service.totalAll()).toBeNull();
    });
  });

  describe('changed$ (успешная запись)', () => {
    let seen: unknown[];
    beforeEach(() => {
      seen = [];
      service.changed$.subscribe((c) => seen.push(c));
    });

    it('add, edit и delete — после успешного ответа, с id и categoryId', () => {
      service.addCard('cat1', A).subscribe();
      httpMock.expectOne(`${API}/cat1`).flush({ id: 'k1', ...A });
      service.updateCard('cat1', 'k1', B).subscribe();
      httpMock.expectOne(`${API}/cat1/k1`).flush({ id: 'k1', ...B });
      service.deleteCard('cat1', 'k1').subscribe();
      httpMock.expectOne(`${API}/cat1/k1`).flush({ success: true });
      expect(seen).toEqual([
        { kind: 'add', id: 'k1', categoryId: 'cat1' },
        { kind: 'edit', id: 'k1', categoryId: 'cat1' },
        { kind: 'delete', id: 'k1', categoryId: 'cat1' },
      ]);
    });

    it('ошибка записи сигнала не даёт', () => {
      service.addCard('cat1', A).subscribe({ error: () => undefined });
      httpMock.expectOne(`${API}/cat1`).flush(null, FAIL);
      service.updateCard('cat1', 'k1', B).subscribe({ error: () => undefined });
      httpMock.expectOne(`${API}/cat1/k1`).flush(null, FAIL);
      service.deleteCard('cat1', 'k1').subscribe({ error: () => undefined });
      httpMock.expectOne(`${API}/cat1/k1`).flush(null, FAIL);
      expect(seen).toEqual([]);
    });
  });
});

describe('CardsService.addCards (пачка)', () => {
  let service: CardsService;
  let httpMock: HttpTestingController;
  const DRAFT = [{ title: 'knife', definition: 'a blade' }, { ...A }];

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting()],
    });
    service = TestBed.inject(CardsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('POST /api/cards/:categoryId/batch с { cards }, ответ { items }', () => {
    let res: unknown;
    service.addCards('cat1', DRAFT).subscribe((r) => (res = r));
    const req = httpMock.expectOne(`${API}/cat1/batch`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ cards: DRAFT });
    const items = [
      { id: 'k1', title: 'knife', definition: 'a blade', notes: '' },
      { id: 'k2', ...A },
    ];
    req.flush({ items }, { status: 201, statusText: 'Created' });
    expect(res).toEqual({ items });
  });

  it('успех шлёт changed$ (add, категория записи)', () => {
    const seen: unknown[] = [];
    service.changed$.subscribe((c) => seen.push(c));
    service.addCards('cat1', DRAFT).subscribe();
    httpMock
      .expectOne(`${API}/cat1/batch`)
      .flush({ items: [{ id: 'k1', ...A }] }, { status: 201, statusText: 'Created' });
    expect(seen).toEqual([{ kind: 'add', id: 'k1', categoryId: 'cat1' }]);
  });

  it('ошибка доходит до подписчика, changed$ молчит', () => {
    const seen: unknown[] = [];
    service.changed$.subscribe((c) => seen.push(c));
    let status = 0;
    service.addCards('cat1', DRAFT).subscribe({ error: (e) => (status = e.status) });
    httpMock.expectOne(`${API}/cat1/batch`).flush(null, { status: 404, statusText: 'Not Found' });
    expect(status).toBe(404);
    expect(seen).toEqual([]);
  });
});
