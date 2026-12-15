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

  describe('loadCards (GET /api/cards/:categoryId)', () => {
    it('LoadStatus: idle -> loading -> loaded, карточки в сторе', () => {
      expect(service.isLoading()).toBe(false);
      expect(service.hasError()).toBe(false);

      service.loadCards('cat1').subscribe();
      expect(service.isLoading()).toBe(true);

      const req = httpMock.expectOne(`${API}/cat1`);
      expect(req.request.method).toBe('GET');
      req.flush({ k1: A, k2: B });

      expect(service.isLoading()).toBe(false);
      expect(service.hasError()).toBe(false);
      expect(service.cards()).toEqual({ k1: A, k2: B });
    });

    it('API-особенность: чужая/несуществующая категория -> 200 {} — loaded с пустым списком, не error', () => {
      service.loadCards('ghost').subscribe();
      httpMock.expectOne(`${API}/ghost`).flush({});
      expect(service.cards()).toEqual({});
      expect(service.hasError()).toBe(false);
      expect(service.isLoading()).toBe(false);
    });

    it('ошибка (400 Invalid id): error, стор пуст; Retry перезапрашивает и снимает error', () => {
      service.loadCards('bad').subscribe();
      httpMock
        .expectOne(`${API}/bad`)
        .flush({ error: 'Invalid id' }, { status: 400, statusText: 'Bad' });
      expect(service.hasError()).toBe(true);
      expect(service.cards()).toEqual({});

      service.loadCards('bad').subscribe();
      expect(service.hasError()).toBe(false);
      expect(service.isLoading()).toBe(true);
      httpMock.expectOne(`${API}/bad`).flush({ k1: A });
      expect(service.cards()).toEqual({ k1: A });
    });

    it('смена категории: карточки прежней очищаются сразу, до ответа', () => {
      service.loadCards('cat1').subscribe();
      httpMock.expectOne(`${API}/cat1`).flush({ k1: A });

      service.loadCards('cat2').subscribe();
      expect(service.cards()).toEqual({});
      expect(service.isLoading()).toBe(true);
      httpMock.expectOne(`${API}/cat2`).flush({ k2: B });
    });

    it('отписка отменяет запрос (switchMap страницы опирается на это)', () => {
      const sub = service.loadCards('cat1').subscribe();
      const req = httpMock.expectOne(`${API}/cat1`);
      sub.unsubscribe();
      expect(req.cancelled).toBe(true);
    });
  });

  describe('POST /api/cards/:categoryId', () => {
    it('шлёт { title, definition, notes } и возвращает карточку с id', () => {
      let res: unknown;
      service.addCard('cat1', B).subscribe((r) => (res = r));
      const req = httpMock.expectOne(`${API}/cat1`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(B);
      req.flush({ id: 'k9', ...B });
      expect(res).toEqual({ id: 'k9', ...B });
    });

    it('ошибка доходит до подписчика, стор не меняется', () => {
      service.loadCards('cat1').subscribe();
      httpMock.expectOne(`${API}/cat1`).flush({ k1: A });
      let status = 0;
      service.addCard('cat1', B).subscribe({ error: (e) => (status = e.status) });
      httpMock.expectOne(`${API}/cat1`).flush(null, FAIL);
      expect(status).toBe(500);
      expect(service.cards()).toEqual({ k1: A });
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

  describe('мутации стора и ownsStore', () => {
    beforeEach(() => {
      service.loadCards('cat1').subscribe();
      httpMock.expectOne(`${API}/cat1`).flush({ k1: A });
    });

    it('addCardToState добавляет карточку с id из ответа', () => {
      service.addCardToState('cat1', 'k2', B);
      expect(service.cards()).toEqual({ k1: A, k2: B });
    });

    it('updateCardInState обновляет карточку', () => {
      service.updateCardInState('cat1', 'k1', B);
      expect(service.cards()).toEqual({ k1: B });
    });

    it('removeCardFromState удаляет только нужную', () => {
      service.addCardToState('cat1', 'k2', B);
      service.removeCardFromState('cat1', 'k1');
      expect(service.cards()).toEqual({ k2: B });
    });

    it('ответ мутации после ухода в другую категорию не меняет стор текущей (ownsStore)', () => {
      service.loadCards('cat2').subscribe();
      httpMock.expectOne(`${API}/cat2`).flush({ x: B });

      service.addCardToState('cat1', 'k3', A);
      service.updateCardInState('cat1', 'x', A);
      service.removeCardFromState('cat1', 'x');

      expect(service.cards()).toEqual({ x: B });
    });

    it('ownsStore переключается сразу при loadCards, ещё до ответа', () => {
      service.loadCards('cat2').subscribe();
      service.addCardToState('cat1', 'k3', A);
      expect(service.cards()).toEqual({});
      httpMock.expectOne(`${API}/cat2`).flush({});
    });
  });
});

describe('CardsService: поиск (GET /api/cards/:id?q=)', () => {
  let service: CardsService;
  let httpMock: HttpTestingController;

  const X = { title: 'passport', definition: 'le passeport', notes: '' };
  const Y = { title: 'ticket', definition: 'le billet', notes: '' };
  const searchReq = (q: string, id = 'cat1') =>
    httpMock.expectOne((r) => r.url === `${API}/${id}` && r.params.get('q') === q);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting()],
    });
    service = TestBed.inject(CardsService);
    httpMock = TestBed.inject(HttpTestingController);
    service.loadCards('cat1').subscribe();
    httpMock.expectOne(`${API}/cat1`).flush({ k1: X, k2: Y });
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
  });

  it('шлёт GET с q для своей категории; полный список не тронут', () => {
    service.search('cat1', 'pass').subscribe();
    expect(service.searchPending()).toBe(true);
    expect(service.shownLoading()).toBe(false);
    vi.advanceTimersByTime(200);
    expect(service.shownLoading()).toBe(true);
    expect(service.isLoading()).toBe(false);
    searchReq('pass').flush({ k1: X });

    expect(service.shown()).toEqual({ k1: X });
    expect(Object.keys(service.cards())).toHaveLength(2);
  });

  it('спецсимволы &, + и # доходят до API без искажений', () => {
    service.search('cat1', 'c++ & a#b').subscribe();
    const req = searchReq('c++ & a#b');
    expect(req.request.urlWithParams).toBe(`${API}/cat1?q=c%2B%2B%20%26%20a%23b`);
    req.flush({});
  });

  it('отписка отменяет запрос и не оставляет pending и спиннера', () => {
    const sub = service.search('cat1', 'pass').subscribe();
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
    service.search('cat1', 'pass').subscribe();
    searchReq('pass').flush({ k1: X });
    service.search('cat1', '').subscribe();
    expect(service.isSearching()).toBe(false);
    expect(service.shown()).toBe(service.cards());
    httpMock.expectNone((r) => r.params.has('q'));
  });

  it('смена категории сбрасывает состояние поиска (запрос отменяет страница)', () => {
    const sub = service.search('cat1', 'pass').subscribe();
    const req = searchReq('pass');
    service.loadCards('cat2').subscribe();
    expect(service.isSearching()).toBe(false);
    // Запрос отменяет отписка страницы: сервис сам подписками не управляет.
    sub.unsubscribe();
    expect(req.cancelled).toBe(true);
    httpMock.expectOne(`${API}/cat2`).flush({});
  });

  it('resetSearch сбрасывает найденное своей категории и не трогает чужую', () => {
    service.search('cat1', 'pass').subscribe();
    searchReq('pass').flush({ k1: X });
    service.resetSearch('other');
    expect(service.found()).toEqual({ k1: X });
    service.resetSearch('cat1');
    expect(service.isSearching()).toBe(false);
    expect(service.found()).toEqual({});
  });

  it('Retry полного списка той же категории не сбрасывает активный поиск', () => {
    service.search('cat1', 'pass').subscribe();
    searchReq('pass').flush({ k1: X });
    service.loadCards('cat1').subscribe();
    expect(service.isSearching()).toBe(true);
    expect(service.found()).toEqual({ k1: X });
    httpMock.expectOne(`${API}/cat1`).flush({ k1: X, k2: Y });
  });

  it('поиск по чужой категории игнорируется (ownsStore)', () => {
    service.search('other', 'pass').subscribe();
    expect(service.isSearching()).toBe(false);
    httpMock.expectNone((r) => r.params.has('q'));
  });

  it('после ошибки новый запрос уходит и отвечает как обычно', () => {
    service.search('cat1', 'pass').subscribe();
    searchReq('pass').flush(null, FAIL);
    expect(service.shownError()).toBe(true);
    expect(service.hasError()).toBe(false);
    service.search('cat1', 'pass').subscribe();
    searchReq('pass').flush({ k1: X });
    expect(service.shown()).toEqual({ k1: X });
  });

  it('поиск, начатый до загрузки полного списка, не мешает ему', () => {
    service.loadCards('cat2').subscribe();
    const full = httpMock.expectOne(`${API}/cat2`);
    service.search('cat2', 'pass').subscribe();
    searchReq('pass', 'cat2').flush({ k1: X });
    full.flush({ k1: X, k3: Y });
    expect(service.found()).toEqual({ k1: X });
    expect(Object.keys(service.cards())).toEqual(['k1', 'k3']);
  });

  it('добавление — только в полный список; правка — в оба; удаление — из обоих', () => {
    service.search('cat1', 'pass').subscribe();
    searchReq('pass').flush({ k1: X });

    service.addCardToState('cat1', 'k9', Y);
    expect(service.cards()['k9']).toEqual(Y);
    expect(service.found()['k9']).toBeUndefined();

    service.updateCardInState('cat1', 'k1', { ...X, title: 'visa' });
    service.updateCardInState('cat1', 'k2', { ...Y, title: 'bus' });
    expect(service.found()['k1'].title).toBe('visa');
    expect(service.found()['k2']).toBeUndefined();
    expect(service.cards()['k2'].title).toBe('bus');

    service.removeCardFromState('cat1', 'k1');
    expect(service.found()).toEqual({});
    expect(service.cards()['k1']).toBeUndefined();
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
