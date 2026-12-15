import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { CardsService } from '../../services/cards';
import { NotifyService } from '../../services/notify';
import { PlayDialog } from '../../components/play-dialog/play-dialog';
import { SearchService } from '../../services/search';
import { Cards } from './cards';

const API = '/api/cards';
const all = (n: number) =>
  Object.fromEntries(
    Array.from({ length: n }, (_, i) => [
      `k${i}`,
      { title: `t${i}`, definition: `d${i}`, notes: '' },
    ]),
  );

describe('Cards: поиск', () => {
  let fixture: ComponentFixture<Cards>;
  let component: Cards;
  let httpMock: HttpTestingController;
  let search: SearchService;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let open: ReturnType<typeof vi.fn>;

  const el = () => fixture.nativeElement as HTMLElement;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const status = () => el().querySelector('[role="status"]')!.textContent!.trim();
  const results = () => el().querySelector<HTMLElement>('div[tabindex="-1"]')!;
  const titles = () =>
    [...el().querySelectorAll('ul[role="list"] h2')].map((h) => h.textContent!.trim());
  const searchReq = (q: string, id = 'c1') =>
    httpMock.expectOne((r) => r.url === `${API}/${id}` && r.params.get('q') === q);
  const playButton = () => el().querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
  const addButton = () =>
    [...el().querySelectorAll('button')].find((b) => b.textContent!.includes('Add Card'))!;

  async function create(n = 3, flushFull = true): Promise<void> {
    fixture = TestBed.createComponent(Cards);
    component = fixture.componentInstance;
    fixture.detectChanges();
    if (flushFull) httpMock.expectOne(`${API}/c1`).flush(all(n));
    await settle();
  }

  async function apply(q: string): Promise<void> {
    search.apply(q);
    await settle();
  }

  beforeEach(() => {
    open = vi.fn(() => ({ afterClosed: () => of(true) }));
    params = new BehaviorSubject(convertToParamMap({ id: 'c1' }));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: MatDialog, useValue: { open } },
        { provide: NotifyService, useValue: { success: vi.fn(), error: vi.fn() } },
        { provide: ActivatedRoute, useValue: { paramMap: params } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    search = TestBed.inject(SearchService);
  });

  afterEach(() => httpMock.verify());

  it('вход задаёт область cards и сбрасывает запрос', async () => {
    search.apply('stale');
    await create();
    expect(search.scope()).toBe('cards');
    expect(search.query()).toBe('');
    expect(titles()).toHaveLength(3);
  });

  it('быстрый ответ: без спиннера, до ответа прежний список; live-текст сразу', async () => {
    await create();
    await apply('t1');
    expect(el().querySelector('mat-spinner')).toBeNull();
    expect(titles()).toHaveLength(3);
    expect(status()).toBe('Searching cards');
    searchReq('t1').flush({ k1: all(3)['k1'] });
    await settle();
    expect(titles()).toEqual(['t1']);
    expect(status()).toBe('1 card found');
  });

  describe('медленный ответ (спиннер не раньше 200 мс)', () => {
    beforeEach(() =>
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] }),
    );
    afterEach(() => vi.useRealTimers());

    it('до 200 мс прежний вид, после — спиннер «Searching cards…»', async () => {
      await create();
      await apply('t1');
      await vi.advanceTimersByTimeAsync(199);
      await settle();
      expect(el().querySelector('mat-spinner')).toBeNull();
      expect(titles()).toHaveLength(3);
      await vi.advanceTimersByTimeAsync(1);
      await settle();
      expect(results().textContent).toContain('Searching cards…');
      searchReq('t1').flush({ k1: all(3)['k1'] });
      await settle();
      expect(titles()).toEqual(['t1']);
    });

    it('старая плашка «No cards match» держится до ответа, новый запрос в неё не попадает', async () => {
      await create();
      await apply('zzz');
      searchReq('zzz').flush({});
      await settle();
      await apply('yyy');
      await vi.advanceTimersByTimeAsync(150);
      await settle();
      expect(results().textContent).toContain('No cards match "zzz"');
      expect(results().textContent).not.toContain('yyy');
      searchReq('yyy').flush({});
      await settle();
      expect(results().textContent).toContain('No cards match "yyy"');
    });

    it('очистка и смена категории до 200 мс снимают таймер и запрос', async () => {
      await create();
      await apply('t1');
      const req = searchReq('t1');
      search.clear();
      await settle();
      await vi.advanceTimersByTimeAsync(500);
      expect(req.cancelled).toBe(true);
      expect(el().querySelector('mat-spinner')).toBeNull();

      await apply('t2');
      const req2 = searchReq('t2');
      params.next(convertToParamMap({ id: 'c2' }));
      await settle();
      await vi.advanceTimersByTimeAsync(500);
      expect(req2.cancelled).toBe(true);
      httpMock.expectOne(`${API}/c2`).flush(all(2));
    });

    it('правка и удаление в эти 200 мс попадают в показанный список', async () => {
      await create();
      await apply('t');
      searchReq('t').flush({ k0: all(3)['k0'], k1: all(3)['k1'] });
      await settle();
      await apply('t1');
      await vi.advanceTimersByTimeAsync(100);
      TestBed.inject(CardsService).removeCardFromState('c1', 'k0');
      await settle();
      expect(titles()).toEqual(['t1']);
      searchReq('t1').flush({ k1: all(3)['k1'] });
      await settle();
    });
  });

  it('несколько найденных: «N cards found»', async () => {
    await create();
    await apply('t');
    searchReq('t').flush(all(2));
    await settle();
    expect(status()).toBe('2 cards found');
  });

  it('ничего не найдено: No cards match "…", не «No cards yet»', async () => {
    await create();
    await apply('zzz');
    searchReq('zzz').flush({});
    await settle();
    expect(results().textContent).toContain('No cards match "zzz"');
    expect(results().textContent).not.toContain('No cards yet');
    expect(status()).toBe('No cards found');
    expect(addButton().disabled).toBe(false);
  });

  it('ошибка поиска и Retry того же запроса с фокусом на #results', async () => {
    await create();
    await apply('t1');
    searchReq('t1').flush(null, { status: 500, statusText: 'x' });
    await settle();
    expect(results().textContent).toContain("Couldn't search cards. Check your connection");
    expect(status()).toBe('Could not search cards');

    document.body.appendChild(el());
    results().querySelector<HTMLButtonElement>('button')!.click();
    await settle();
    expect(document.activeElement).toBe(results());
    searchReq('t1').flush({ k1: all(3)['k1'] });
    await settle();
    expect(titles()).toEqual(['t1']);
    el().remove();
  });

  it('очистка возвращает полный список без запроса: «N cards loaded»', async () => {
    await create();
    await apply('t1');
    searchReq('t1').flush({ k1: all(3)['k1'] });
    await settle();
    search.clear();
    await settle();
    expect(titles()).toHaveLength(3);
    expect(status()).toBe('3 cards loaded');
    httpMock.expectNone((r) => r.params.has('q'));
  });

  it('ответ старого запроса после нового не меняет список', async () => {
    await create();
    await apply('a');
    const first = httpMock.expectOne((r) => r.params.get('q') === 'a');
    await apply('ab');
    searchReq('ab').flush({ k2: all(3)['k2'] });
    await settle();
    expect(first.cancelled).toBe(true);
    expect(titles()).toEqual(['t2']);
  });

  it('уход со страницы отменяет идущий поиск', async () => {
    await create();
    await apply('t1');
    const req = searchReq('t1');
    fixture.destroy();
    expect(req.cancelled).toBe(true);
  });

  it('смена :id: запрос сбрасывается, поиск прежней категории отменён, список новой загружается', async () => {
    await create();
    await apply('t1');
    const req = searchReq('t1');

    params.next(convertToParamMap({ id: 'c2' }));
    await settle();

    expect(req.cancelled).toBe(true);
    expect(search.query()).toBe('');
    httpMock.expectOne(`${API}/c2`).flush(all(2));
    await settle();
    expect(titles()).toHaveLength(2);
    expect(status()).toBe('2 cards loaded');
    httpMock.expectNone((r) => r.params.has('q'));
  });

  it('Play при активном запросе получает ВСЕ карточки; доступность считается по полному списку', async () => {
    await create(10);
    await apply('t1');
    searchReq('t1').flush({ k1: all(10)['k1'] });
    await settle();

    expect(playButton().getAttribute('aria-disabled')).toBeNull();
    component.onPlayModeFirst();
    const [dialog, config] = open.mock.calls[0];
    expect(dialog).toBe(PlayDialog);
    let loaded: unknown[] = [];
    config.data.load().subscribe((c: unknown[]) => (loaded = c));
    expect(loaded).toHaveLength(10);
  });

  it('при 3 карточках Play недоступна и при найденных 3, и при пустой выдаче', async () => {
    await create(3);
    await apply('zzz');
    searchReq('zzz').flush({});
    await settle();
    expect(playButton().getAttribute('aria-disabled')).toBe('true');
  });

  it('поиск до загрузки полного списка: найденное видно, Add ждёт полный список', async () => {
    await create(3, false);
    const full = httpMock.expectOne(`${API}/c1`);
    await apply('t1');
    searchReq('t1').flush({ k1: all(3)['k1'] });
    await settle();
    expect(titles()).toEqual(['t1']);
    expect(addButton().disabled).toBe(true);
    full.flush(all(3));
    await settle();
    expect(titles()).toEqual(['t1']);
    expect(addButton().disabled).toBe(false);
  });

  it('добавленная карточка не появляется в найденном; правка обновляет; удаление фокусирует соседа или #results', async () => {
    await create();
    await apply('t');
    searchReq('t').flush({ k0: all(3)['k0'], k1: all(3)['k1'] });
    await settle();

    TestBed.inject(CardsService).addCardToState('c1', 'n', {
      title: 'tNew',
      definition: '',
      notes: '',
    });
    TestBed.inject(CardsService).updateCardInState('c1', 'k0', {
      title: 'edited',
      definition: 'd',
      notes: '',
    });
    await settle();
    expect(titles()).toEqual(['edited', 't1']);

    document.body.appendChild(el());
    component.onDeleteCard('k0', 'edited');
    httpMock.expectOne(`${API}/c1/k0`).flush({ success: true });
    await settle();
    expect(titles()).toEqual(['t1']);
    expect(document.activeElement).toBe(el().querySelector('button[data-id="k1"]'));

    component.onDeleteCard('k1', 't1');
    httpMock.expectOne(`${API}/c1/k1`).flush({ success: true });
    await settle();
    expect(results().textContent).toContain('No cards match "t"');
    expect(document.activeElement).toBe(results());
    el().remove();
  });

  it('строка Results for: только при запросе, «Clear» очищает и фокусирует #results', async () => {
    await create();
    expect(el().querySelector('div.md\\:hidden')).toBeNull();
    await apply('t1');
    searchReq('t1').flush({ k1: all(3)['k1'] });
    await settle();
    const row = el().querySelector<HTMLElement>('div.md\\:hidden')!;
    expect(row.textContent).toContain('Results for "t1"');

    document.body.appendChild(el());
    row.querySelector('button')!.click();
    await settle();
    expect(search.query()).toBe('');
    expect(document.activeElement).toBe(results());
    expect(titles()).toHaveLength(3);
    el().remove();
  });

  describe('конвейеры чтения', () => {
    const FAIL = { status: 500, statusText: 'x' };

    it('быстрое переключение категорий: запрос прежней отменён, ответ новой не перезаписывается', async () => {
      await create(3, false);
      const stale = httpMock.expectOne(`${API}/c1`);
      params.next(convertToParamMap({ id: 'c2' }));
      await settle();
      const fresh = httpMock.expectOne(`${API}/c2`);
      expect(stale.cancelled).toBe(true);

      fresh.flush(all(2));
      await settle();
      expect(titles()).toEqual(['t0', 't1']);
      expect(status()).toBe('2 cards loaded');
    });

    it('Retry, пока запрос списка идёт: прежний отменён, список от последнего ответа', async () => {
      await create(3, false);
      httpMock.expectOne(`${API}/c1`).flush(null, FAIL);
      await settle();

      component.onRetry();
      const first = httpMock.expectOne(`${API}/c1`);
      component.onRetry();
      const second = httpMock.expectOne(`${API}/c1`);
      expect(first.cancelled).toBe(true);

      second.flush(all(2));
      await settle();
      expect(titles()).toHaveLength(2);
    });

    it('уход со страницы отменяет запрос списка, новый заход грузит заново', async () => {
      await create(3, false);
      const req = httpMock.expectOne(`${API}/c1`);
      fixture.destroy();
      expect(req.cancelled).toBe(true);

      await create(2);
      expect(titles()).toHaveLength(2);
    });

    it('после ошибки списка Retry шлёт новый запрос, и поиск потом работает', async () => {
      await create(3, false);
      httpMock.expectOne(`${API}/c1`).flush(null, FAIL);
      await settle();
      expect(status()).toBe('Could not load cards');

      component.onRetry();
      httpMock.expectOne(`${API}/c1`).flush(all(3));
      await settle();
      expect(titles()).toHaveLength(3);

      await apply('t1');
      searchReq('t1').flush({ k1: all(3)['k1'] });
      await settle();
      expect(titles()).toEqual(['t1']);
    });

    it('после ошибки поиска Retry шлёт новый запрос, и следующие запросы работают', async () => {
      await create();
      await apply('t1');
      searchReq('t1').flush(null, FAIL);
      await settle();

      component.onRetry();
      searchReq('t1').flush(null, FAIL);
      await settle();
      expect(status()).toBe('Could not search cards');

      await apply('t2');
      searchReq('t2').flush({ k2: all(3)['k2'] });
      await settle();
      expect(titles()).toEqual(['t2']);
      expect(status()).toBe('1 card found');
    });

    it('Retry списка не отменяет идущий поиск', async () => {
      await create(3, false);
      httpMock.expectOne(`${API}/c1`).flush(null, FAIL);
      await settle();
      await apply('t1');
      const searchRequest = searchReq('t1');

      component.onRetry();
      const list = httpMock.expectOne(`${API}/c1`);
      expect(searchRequest.cancelled).toBe(false);

      list.flush(all(3));
      searchRequest.flush({ k1: all(3)['k1'] });
      await settle();
      expect(titles()).toEqual(['t1']);
    });

    it('новый запрос поиска не отменяет идущую загрузку списка', async () => {
      await create(3, false);
      const list = httpMock.expectOne(`${API}/c1`);
      await apply('t1');
      const searchRequest = searchReq('t1');
      expect(list.cancelled).toBe(false);

      list.flush(all(3));
      searchRequest.flush({ k1: all(3)['k1'] });
      await settle();
      expect(titles()).toEqual(['t1']);
    });
  });
});
