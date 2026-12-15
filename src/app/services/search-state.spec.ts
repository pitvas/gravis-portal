import { Subject } from 'rxjs';
import { SearchState, SEARCH_SPINNER_DELAY_MS } from './search-state';

describe('SearchState', () => {
  let state: SearchState<string>;
  let src: Subject<Record<string, string>>;

  beforeEach(() => {
    vi.useFakeTimers();
    state = new SearchState<string>();
    src = new Subject();
  });
  afterEach(() => vi.useRealTimers());

  it('первый поиск: до паузы запрос не зафиксирован (виден полный список), pending сразу', () => {
    state.run('a', () => src);
    expect(state.pending()).toBe(true);
    expect(state.isSearching()).toBe(false);
    vi.advanceTimersByTime(SEARCH_SPINNER_DELAY_MS - 1);
    expect(state.isSearching()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(state.isSearching()).toBe(true);
    expect(state.loading()).toBe(true);
    expect(state.pending()).toBe(false);
  });

  it('ответ раньше паузы фиксирует запрос и результат вместе, спиннера не было', () => {
    state.run('a', () => src);
    src.next({ k: 'v' });
    expect(state.query()).toBe('a');
    expect(state.found()).toEqual({ k: 'v' });
    expect(state.loading()).toBe(false);
    vi.advanceTimersByTime(500);
    expect(state.loading()).toBe(false);
  });

  it('ошибка раньше паузы: failed с зафиксированным запросом; таймер снят', () => {
    state.run('a', () => src);
    src.error(new Error('x'));
    expect(state.failed()).toBe(true);
    expect(state.query()).toBe('a');
    vi.advanceTimersByTime(500);
    expect(state.failed()).toBe(true);
  });

  it('новый запрос в паузе: прежний результат и запрос остаются до ответа нового', () => {
    state.run('a', () => src);
    src.next({ k: 'v' });
    const next = new Subject<Record<string, string>>();
    state.run('b', () => next);
    vi.advanceTimersByTime(100);
    expect(state.query()).toBe('a');
    expect(state.found()).toEqual({ k: 'v' });
    next.next({});
    expect(state.query()).toBe('b');
  });

  it('ответ старого запроса после нового игнорируется', () => {
    const old = new Subject<Record<string, string>>();
    state.run('a', () => old);
    state.run('b', () => src);
    old.next({ stale: '1' });
    expect(state.found()).toEqual({});
    src.next({ k: 'v' });
    expect(state.found()).toEqual({ k: 'v' });
  });

  it('пустой запрос и reset снимают таймер и pending', () => {
    state.run('a', () => src);
    state.run('', () => src);
    vi.advanceTimersByTime(500);
    expect(state.isSearching()).toBe(false);
    expect(state.pending()).toBe(false);
    state.run('a', () => src);
    state.reset();
    vi.advanceTimersByTime(500);
    expect(state.isSearching()).toBe(false);
  });
});
