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

  it('холодный: до подписки ничего не происходит', () => {
    state.run('a', () => src);
    expect(state.pending()).toBe(false);
    expect(src.observed).toBe(false);
  });

  it('первый поиск: до паузы запрос не зафиксирован (виден полный список), pending сразу', () => {
    state.run('a', () => src).subscribe();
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
    state.run('a', () => src).subscribe();
    src.next({ k: 'v' });
    expect(state.query()).toBe('a');
    expect(state.found()).toEqual({ k: 'v' });
    expect(state.loading()).toBe(false);
    expect(state.pending()).toBe(false);
    vi.advanceTimersByTime(500);
    expect(state.loading()).toBe(false);
  });

  it('ошибка раньше паузы: failed с зафиксированным запросом; таймер снят', () => {
    state.run('a', () => src).subscribe();
    src.error(new Error('x'));
    expect(state.failed()).toBe(true);
    expect(state.query()).toBe('a');
    expect(state.pending()).toBe(false);
    vi.advanceTimersByTime(500);
    expect(state.failed()).toBe(true);
  });

  it('ответ после спиннера снимает его и заменяет результатом', () => {
    state.run('a', () => src).subscribe();
    vi.advanceTimersByTime(SEARCH_SPINNER_DELAY_MS);
    src.next({ k: 'v' });
    expect(state.loading()).toBe(false);
    expect(state.found()).toEqual({ k: 'v' });
  });

  it('отписка: источник отписан, таймера и pending не осталось, запрос не зафиксирован', () => {
    const sub = state.run('a', () => src).subscribe();
    sub.unsubscribe();
    expect(src.observed).toBe(false);
    expect(state.pending()).toBe(false);
    vi.advanceTimersByTime(500);
    expect(state.isSearching()).toBe(false);
    expect(state.loading()).toBe(false);
  });

  it('отписка после спиннера оставляет запрос зафиксированным до reset', () => {
    const sub = state.run('a', () => src).subscribe();
    vi.advanceTimersByTime(SEARCH_SPINNER_DELAY_MS);
    sub.unsubscribe();
    expect(state.pending()).toBe(false);
    state.reset();
    expect(state.isSearching()).toBe(false);
    expect(state.loading()).toBe(false);
  });

  it('пустой запрос — очистка без источника; reset сбрасывает всё', () => {
    const source = vi.fn(() => src);
    state.run('a', () => src).subscribe();
    src.next({ k: 'v' });
    state.run('', source).subscribe();
    expect(source).not.toHaveBeenCalled();
    expect(state.isSearching()).toBe(false);
    expect(state.found()).toEqual({});
    expect(state.pending()).toBe(false);

    state.run('b', () => src).subscribe();
    state.reset();
    expect(state.isSearching()).toBe(false);
  });
});
