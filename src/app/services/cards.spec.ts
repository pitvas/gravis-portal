import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Card, CardsService } from './cards';

const API = 'http://localhost:3000/api/cards';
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

      service.loadCards('cat1');
      expect(service.isLoading()).toBe(true);

      const req = httpMock.expectOne(`${API}/cat1`);
      expect(req.request.method).toBe('GET');
      req.flush({ k1: A, k2: B });

      expect(service.isLoading()).toBe(false);
      expect(service.hasError()).toBe(false);
      expect(service.cards()).toEqual({ k1: A, k2: B });
    });

    it('API-особенность: чужая/несуществующая категория -> 200 {} — loaded с пустым списком, не error', () => {
      service.loadCards('ghost');
      httpMock.expectOne(`${API}/ghost`).flush({});
      expect(service.cards()).toEqual({});
      expect(service.hasError()).toBe(false);
      expect(service.isLoading()).toBe(false);
    });

    it('ошибка (400 Invalid id): error, стор пуст; Retry перезапрашивает и снимает error', () => {
      service.loadCards('bad');
      httpMock
        .expectOne(`${API}/bad`)
        .flush({ error: 'Invalid id' }, { status: 400, statusText: 'Bad' });
      expect(service.hasError()).toBe(true);
      expect(service.cards()).toEqual({});

      service.loadCards('bad');
      expect(service.hasError()).toBe(false);
      expect(service.isLoading()).toBe(true);
      httpMock.expectOne(`${API}/bad`).flush({ k1: A });
      expect(service.cards()).toEqual({ k1: A });
    });

    it('смена категории: карточки прежней очищаются сразу, до ответа', () => {
      service.loadCards('cat1');
      httpMock.expectOne(`${API}/cat1`).flush({ k1: A });

      service.loadCards('cat2');
      expect(service.cards()).toEqual({});
      expect(service.isLoading()).toBe(true);
      httpMock.expectOne(`${API}/cat2`).flush({ k2: B });
    });

    it('поздний ответ старой категории игнорируется (latestRequestId)', () => {
      service.loadCards('cat1');
      const stale = httpMock.expectOne(`${API}/cat1`);
      service.loadCards('cat2');
      const fresh = httpMock.expectOne(`${API}/cat2`);

      fresh.flush({ k2: B });
      stale.flush({ k1: A });

      expect(service.cards()).toEqual({ k2: B });
    });

    it('поздняя ОШИБКА старой категории не затирает свежий список и не включает error', () => {
      service.loadCards('cat1');
      const stale = httpMock.expectOne(`${API}/cat1`);
      service.loadCards('cat2');
      httpMock.expectOne(`${API}/cat2`).flush({ k2: B });

      stale.flush(null, FAIL);

      expect(service.hasError()).toBe(false);
      expect(service.cards()).toEqual({ k2: B });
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
      service.loadCards('cat1');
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
      service.loadCards('cat1');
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
      service.loadCards('cat2');
      httpMock.expectOne(`${API}/cat2`).flush({ x: B });

      service.addCardToState('cat1', 'k3', A);
      service.updateCardInState('cat1', 'x', A);
      service.removeCardFromState('cat1', 'x');

      expect(service.cards()).toEqual({ x: B });
    });

    it('ownsStore переключается сразу при loadCards, ещё до ответа', () => {
      service.loadCards('cat2');
      service.addCardToState('cat1', 'k3', A);
      expect(service.cards()).toEqual({});
      httpMock.expectOne(`${API}/cat2`).flush({});
    });
  });
});
