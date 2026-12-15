import { Subject, switchMap } from 'rxjs';
import { ListPage } from './list-page';
import { ListRequest, ListState, SEARCH_SPINNER_DELAY_MS, listParams } from './list-state';

const req = (over: Partial<ListRequest> = {}): ListRequest => ({
  page: 1,
  sort: 'newest',
  query: '',
  reason: 'load',
  ...over,
});
const page = (items: string[], over: Partial<ListPage<string>> = {}): ListPage<string> => ({
  items,
  page: 1,
  limit: 12,
  total: items.length,
  ...over,
});

describe('listParams', () => {
  it('page, limit и sort всегда; q только непустой', () => {
    expect(listParams(req({ page: 3, sort: 'title-asc' })).toString()).toBe(
      'page=3&limit=12&sort=title-asc',
    );
  });

  it('спецсимволы запроса кодируются и читаются обратно без искажений', () => {
    const params = listParams(req({ query: 'a&b+c#d' }));
    expect(params.get('q')).toBe('a&b+c#d');
    expect(params.toString()).not.toContain('&b');
  });
});

describe('ListState', () => {
  let state: ListState<string>;
  let src: Subject<ListPage<string>>;
  const run = (r: ListRequest = req()) => state.run(r, () => src);

  beforeEach(() => {
    vi.useFakeTimers();
    state = new ListState<string>();
    src = new Subject();
  });
  afterEach(() => vi.useRealTimers());

  // Доводит state до показанной страницы: p1..p3 (total 30), порядок newest.
  function loaded(): void {
    const first = new Subject<ListPage<string>>();
    state.run(req(), () => first).subscribe();
    first.next(page(['a', 'b', 'c'], { total: 30 }));
  }

  it('холодный: до подписки ничего не происходит', () => {
    run();
    expect(state.pending()).toBeNull();
    expect(state.status()).toBe('idle');
    expect(src.observed).toBe(false);
  });

  it('первая загрузка: спиннер сразу, строки нет (total и knownTotal null)', () => {
    run().subscribe();
    expect(state.status()).toBe('loading');
    expect(state.total()).toBeNull();
    expect(state.knownTotal()).toBeNull();
    expect(state.pending()).toBe('load');
  });

  it('успех: экран, page и total из ответа, ответ уходит наружу', () => {
    const seen: ListPage<string>[] = [];
    run(req({ page: 9 })).subscribe((r) => seen.push(r));
    const answer = page(['a', 'b'], { page: 4, total: 40 });
    src.next(answer);
    expect(state.items()).toEqual(['a', 'b']);
    expect(state.page()).toBe(4);
    expect(state.total()).toBe(40);
    expect(state.knownTotal()).toBe(40);
    expect(state.status()).toBe('loaded');
    expect(state.pending()).toBeNull();
    expect(seen).toEqual([answer]);
  });

  it('смена страницы: до 200 мс прежний экран, спиннер после; число прежнее', () => {
    loaded();
    run(req({ page: 2 })).subscribe();
    expect(state.pending()).toBe('load');
    vi.advanceTimersByTime(SEARCH_SPINNER_DELAY_MS - 1);
    expect(state.status()).toBe('loaded');
    expect(state.items()).toEqual(['a', 'b', 'c']);
    vi.advanceTimersByTime(1);
    expect(state.status()).toBe('loading');
    expect(state.items()).toEqual([]);
    expect(state.total()).toBe(30);
    expect(state.pending()).toBe('load');
  });

  it('быстрый ответ: без спиннера, таймер снят', () => {
    loaded();
    run(req({ page: 2 })).subscribe();
    src.next(page(['d'], { page: 2, total: 30 }));
    expect(state.items()).toEqual(['d']);
    vi.advanceTimersByTime(500);
    expect(state.status()).toBe('loaded');
  });

  it('ответ после спиннера снимает его', () => {
    loaded();
    run(req({ page: 2 })).subscribe();
    vi.advanceTimersByTime(SEARCH_SPINNER_DELAY_MS);
    src.next(page(['d'], { page: 2, total: 30 }));
    expect(state.status()).toBe('loaded');
    expect(state.page()).toBe(2);
  });

  it('reason sort и refresh доходят до pending', () => {
    loaded();
    run(req({ reason: 'sort' })).subscribe();
    expect(state.pending()).toBe('sort');
  });

  it('запрос зафиксирован по ответу, а не при подписке: старт поиска виден полным списком', () => {
    loaded();
    run(req({ query: 'pa' })).subscribe();
    expect(state.query()).toBe('');
    expect(state.isSearching()).toBe(false);
    src.next(page(['pa'], { total: 1 }));
    expect(state.query()).toBe('pa');
    expect(state.total()).toBe(1);
    expect(state.knownTotal()).toBe(1);
  });

  it('спиннер поиска: total пуст (чужой список), knownTotal последний, запрос зафиксирован', () => {
    loaded();
    run(req({ query: 'pa' })).subscribe();
    vi.advanceTimersByTime(SEARCH_SPINNER_DELAY_MS);
    expect(state.loading()).toBe(true);
    expect(state.query()).toBe('pa');
    expect(state.total()).toBeNull();
    expect(state.knownTotal()).toBe(30);
  });

  it('очистка поиска: так же, число пустое до ответа', () => {
    loaded();
    run(req({ query: 'pa' })).subscribe();
    src.next(page(['pa'], { total: 1 }));
    const next = new Subject<ListPage<string>>();
    state.run(req(), () => next).subscribe();
    vi.advanceTimersByTime(SEARCH_SPINNER_DELAY_MS);
    expect(state.total()).toBeNull();
    expect(state.knownTotal()).toBe(1);
    next.next(page(['a'], { total: 30 }));
    expect(state.total()).toBe(30);
    expect(state.isSearching()).toBe(false);
  });

  it('ошибка: error, записи убраны, total и knownTotal прежние, наружу ничего', () => {
    loaded();
    const seen: unknown[] = [];
    let done = false;
    run(req({ page: 2 })).subscribe({ next: (r) => seen.push(r), complete: () => (done = true) });
    src.error(new Error('x'));
    expect(state.failed()).toBe(true);
    expect(state.items()).toEqual([]);
    expect(state.total()).toBe(30);
    expect(state.knownTotal()).toBe(30);
    expect(state.pending()).toBeNull();
    expect(seen).toEqual([]);
    expect(done).toBe(true);
    vi.advanceTimersByTime(500);
    expect(state.failed()).toBe(true);
  });

  it('ошибка поиска с полного списка: число прежнего списка к найденному не относится', () => {
    loaded();
    run(req({ query: 'pa' })).subscribe();
    src.error(new Error('x'));
    expect(state.query()).toBe('pa');
    expect(state.total()).toBeNull();
    expect(state.knownTotal()).toBe(30);
  });

  it('ошибка первой загрузки: knownTotal остаётся null', () => {
    run().subscribe();
    src.error(new Error('x'));
    expect(state.failed()).toBe(true);
    expect(state.knownTotal()).toBeNull();
  });

  it('повтор после ошибки: спиннер сразу (показывать нечего), затем список', () => {
    loaded();
    run(req({ page: 2 })).subscribe();
    src.error(new Error('x'));
    const retry = new Subject<ListPage<string>>();
    state.run(req({ page: 2 }), () => retry).subscribe();
    expect(state.status()).toBe('loading');
    expect(state.total()).toBe(30);
    retry.next(page(['d'], { page: 2, total: 30 }));
    expect(state.status()).toBe('loaded');
    expect(state.items()).toEqual(['d']);
  });

  it('второй запрос при уже показанном спиннере: спиннер остаётся, прежний отменён', () => {
    loaded();
    const first = new Subject<ListPage<string>>();
    const sub = state.run(req({ page: 2 }), () => first).subscribe();
    vi.advanceTimersByTime(SEARCH_SPINNER_DELAY_MS);
    sub.unsubscribe();
    expect(first.observed).toBe(false);
    expect(state.pending()).toBeNull();
    run(req({ page: 3, reason: 'load' })).subscribe();
    expect(state.status()).toBe('loading');
    expect(state.total()).toBe(30);
    expect(state.pending()).toBe('load');
    src.next(page(['x'], { page: 3, total: 30 }));
    expect(state.page()).toBe(3);
  });

  it('второй запрос с другим запросом поверх спиннера: подпись и число переходят сразу', () => {
    loaded();
    run(req({ query: 'pa' })).subscribe();
    vi.advanceTimersByTime(SEARCH_SPINNER_DELAY_MS);
    const other = new Subject<ListPage<string>>();
    state.run(req(), () => other).subscribe();
    expect(state.query()).toBe('');
    expect(state.total()).toBeNull();
    expect(state.loading()).toBe(true);
  });

  it('новый запрос отменяет прежний (switchMap страницы): устаревший ответ не виден', () => {
    loaded();
    const trigger = new Subject<ListRequest>();
    const sources = [new Subject<ListPage<string>>(), new Subject<ListPage<string>>()];
    let i = 0;
    const sub = trigger.pipe(switchMap((r) => state.run(r, () => sources[i++]))).subscribe();
    trigger.next(req({ page: 2 }));
    trigger.next(req({ page: 3 }));
    expect(sources[0].observed).toBe(false);
    sources[1].next(page(['z'], { page: 3, total: 30 }));
    expect(state.items()).toEqual(['z']);
    expect(state.pending()).toBeNull();
    sub.unsubscribe();
  });

  it('отписка: источник отписан, pending снят, таймера нет', () => {
    loaded();
    const sub = run(req({ page: 2 })).subscribe();
    sub.unsubscribe();
    expect(src.observed).toBe(false);
    expect(state.pending()).toBeNull();
    vi.advanceTimersByTime(500);
    expect(state.status()).toBe('loaded');
  });

  it('pending вытесненного запроса не снимает отметку нового', () => {
    loaded();
    const old = run(req({ page: 2 })).subscribe();
    const next = new Subject<ListPage<string>>();
    state.run(req({ page: 3, reason: 'sort' }), () => next).subscribe();
    old.unsubscribe();
    expect(state.pending()).toBe('sort');
  });

  it('reset: всё обнулено, включая knownTotal', () => {
    loaded();
    state.reset();
    expect(state.items()).toEqual([]);
    expect(state.page()).toBe(1);
    expect(state.total()).toBeNull();
    expect(state.knownTotal()).toBeNull();
    expect(state.query()).toBe('');
    expect(state.status()).toBe('idle');
    expect(state.pending()).toBeNull();
  });

  it('после reset первая загрузка снова со спиннером сразу', () => {
    loaded();
    state.reset();
    run().subscribe();
    expect(state.status()).toBe('loading');
  });
});
