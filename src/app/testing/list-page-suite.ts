import { TestBed } from '@angular/core/testing';
import { Kind, ListPageHarness, setupListPage } from './list-page-harness';
import { stubWebStorage } from './memory-storage';

const FAKE_TIMERS = {
  toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] as (
    'setTimeout' | 'clearTimeout' | 'setInterval' | 'clearInterval'
  )[],
};

// Сценарии docs/specs/lists.md и search.md, общие для страниц категорий и карточек.
// Критерий приёмки — в названии теста.
export function defineListPageSuite(kind: Kind): void {
  describe(`${kind.name}: списки со страницами (общий сценарий)`, () => {
    let h: ListPageHarness;
    const url = (query = '') => `${kind.url}${query}`;
    const range = (from: number, count: number) =>
      Array.from({ length: count }, (_, i) => from + i);
    const otherKey = kind.name === 'cards' ? 'gravis.sort.categories' : 'gravis.sort.cards';

    beforeEach(() => {
      stubWebStorage();
      h = setupListPage(kind);
    });
    afterEach(() => {
      h.http.verify();
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    // Первая страница из 12 записей, всего 100 (9 страниц).
    const loadFirst = (query = '') =>
      h.load(
        range(1, 12),
        { page: query.includes('page=') ? Number(query.split('=')[1]) : 1, total: 100 },
        url(query),
      );

    describe('страницы и адрес', () => {
      it('вход на ?page=3 шлёт один GET page=3&limit=12&sort=newest', async () => {
        await h.enter(url('?page=3'));
        const req = h.get({ page: 3, sort: 'newest', q: null });
        expect(req.request.params.get('limit')).toBe('12');
        await h.reply(req, range(25, 12), { page: 3, total: 100 });
        expect(h.path).toBe(url('?page=3'));
      });

      it('вход без параметра шлёт page=1', async () => {
        await loadFirst();
        expect(h.path).toBe(url());
        expect(h.labels).toHaveLength(12);
      });

      it('клик по странице меняет адрес и добавляет шаг истории, «Назад» возвращает прежнюю', async () => {
        await loadFirst();
        await h.click(h.pageButton(2));
        expect(h.path).toBe(url('?page=2'));
        await h.reply(h.get({ page: 2 }), range(13, 12), { page: 2, total: 100 });
        await h.click(h.pageButton(3));
        expect(h.path).toBe(url('?page=3'));
        await h.reply(h.get({ page: 3 }), range(25, 12), { page: 3, total: 100 });

        await h.back();
        expect(h.path).toBe(url('?page=2'));
        await h.reply(h.get({ page: 2 }), range(13, 12), { page: 2, total: 100 });
        expect(h.pageButton(2).getAttribute('aria-current')).toBe('page');
      });

      it('у первой страницы параметра page нет', async () => {
        await loadFirst('?page=2');
        await h.click(h.pageButton(1));
        expect(h.path).toBe(url());
        await h.reply(h.get({ page: 1 }), range(1, 12), { page: 1, total: 100 });
      });

      it.each(['abc', '0', '-1', '1.5'])(
        '?page=%s открывает первую страницу, адрес исправлен без шага истории',
        async (garbage) => {
          await h.enter(url(`?page=${garbage}`));
          const req = h.get({ page: 1 });
          const steps = history.length;
          await h.reply(req, range(1, 12), { page: 1, total: 100 });
          expect(h.path).toBe(url());
          expect(history.length).toBe(steps);
        },
      );

      it('API вернул другую страницу: адрес исправлен без шага истории и без второго запроса', async () => {
        await h.enter(url('?page=12'));
        const req = h.get({ page: 12 });
        const steps = history.length;
        await h.reply(req, range(97, 4), { page: 9, total: 100 });
        h.noGet();
        expect(h.path).toBe(url('?page=9'));
        expect(history.length).toBe(steps);
        expect(h.labels).toHaveLength(4);
        expect(h.pageButton(9).getAttribute('aria-current')).toBe('page');
      });

      it('быстрые клики: прежний запрос отменён, на экране последняя выбранная', async () => {
        await loadFirst();
        await h.click(h.pageButton(2));
        const second = h.get({ page: 2 });
        await h.click(h.pageButton(3));
        expect(second.cancelled).toBe(true);
        await h.reply(h.get({ page: 3 }), range(25, 12), { page: 3, total: 100 });
        expect(h.labels[0]).toContain('Item 25');
        expect(h.pageButton(3).getAttribute('aria-current')).toBe('page');
      });

      it('порядок записей на экране — как в ответе API', async () => {
        await h.load([5, 1, 3], { total: 3 });
        expect(h.labels.map((l) => l.match(/Item \d/)![0])).toEqual(['Item 5', 'Item 1', 'Item 3']);
      });

      it('номер страницы подсвечивается сразу при клике, не дожидаясь ответа', async () => {
        await loadFirst();
        await h.click(h.pageButton(4));
        expect(h.pageButton(4).getAttribute('aria-current')).toBe('page');
        h.get({ page: 4 });
      });
    });

    describe('сортировка', () => {
      it('выбор порядка шлёт один запрос первой страницы и убирает page из адреса без шага в истории', async () => {
        await loadFirst('?page=3');
        const steps = history.length;
        await h.choose('title-asc');
        const req = h.get({ page: 1, sort: 'title-asc' });
        expect(h.path).toBe(url());
        expect(history.length).toBe(steps);
        await h.reply(req, range(1, 12), { page: 1, total: 100 });
        h.noGet();
        expect(h.select!.value).toBe('title-asc');
      });

      it('порядок переживает перезагрузку, у категорий и карточек он свой', async () => {
        await loadFirst();
        await h.choose('title-desc');
        await h.reply(h.get({ sort: 'title-desc' }), range(1, 12), { total: 100 });
        expect(localStorage.getItem(kind.sortKey)).toBe('title-desc');
        expect(localStorage.getItem(otherKey)).toBeNull();
      });

      it('сохранённый порядок уходит в первом запросе', async () => {
        localStorage.setItem(kind.sortKey, 'title-asc');
        await h.enter();
        await h.reply(h.get({ sort: 'title-asc' }), range(1, 12), { total: 100 });
        expect(h.select!.value).toBe('title-asc');
      });

      it('порядок другого списка не влияет', async () => {
        localStorage.setItem(otherKey, 'title-asc');
        await h.enter();
        await h.reply(h.get({ sort: 'newest' }), [1, 2], { total: 2 });
      });

      it.each(['oldest', '', '{"x":1}'])(
        'мусор %j в хранилище — «Newest first»',
        async (garbage) => {
          localStorage.setItem(kind.sortKey, garbage);
          await h.enter();
          await h.reply(h.get({ sort: 'newest' }), [1, 2], { total: 2 });
          expect(h.select!.value).toBe('newest');
        },
      );

      it('недоступное хранилище — «Newest first» без ошибки', async () => {
        vi.stubGlobal('localStorage', {
          getItem: () => {
            throw new Error('denied');
          },
          setItem: () => {
            throw new Error('denied');
          },
        });
        await h.enter();
        await h.reply(h.get({ sort: 'newest' }), [1, 2], { total: 2 });
        await h.choose('title-asc');
        await h.reply(h.get({ sort: 'title-asc' }), [1, 2], { total: 2 });
        expect(h.select!.value).toBe('title-asc');
      });

      it('при total меньше 2 выбора порядка нет, при двух есть', async () => {
        await h.load([1], { total: 1 });
        expect(h.select).toBeNull();
        expect(h.q('p')!.textContent!.trim()).toBe(`1 ${kind.one}`);
      });

      it('две записи — выбор порядка есть', async () => {
        await h.load([1, 2], { total: 2 });
        expect(h.select).not.toBeNull();
        const options = [...h.select!.options].map((o) => o.textContent!.trim());
        expect(options).toEqual(['Newest first', 'A–Z', 'Z–A']);
        expect(h.q('label[for="sort-order"]')!.textContent).toContain('Sort by');
      });

      it('одна страница — переключателя нет, несколько — есть', async () => {
        await h.load(range(1, 12), { total: 12 });
        expect(h.pagerNav).toBeNull();
      });
    });

    describe('операции', () => {
      const openAdd = async () => {
        await h.click(h.button(kind.addText));
        return h.dialogData<{ save: (v: unknown) => import('rxjs').Observable<unknown> }>();
      };
      const post = (n: number) =>
        h.http
          .expectOne((r) => r.method === 'POST' && r.url === kind.createUrl)
          .flush({
            id: `i${n}`,
            ...kind.payload,
          });
      const deleteButton = (n: number) =>
        h.q<HTMLButtonElement>(`button[aria-label="${kind.deleteLabel(n)}"]`)!;

      it('добавление: один GET первой страницы при любом порядке, адрес без page, шага истории нет', async () => {
        await loadFirst('?page=3');
        await h.choose('title-desc');
        await h.reply(h.get({ page: 1, sort: 'title-desc' }), range(1, 12), { total: 100 });
        await h.click(h.pageButton(3));
        await h.reply(h.get({ page: 3, sort: 'title-desc' }), range(25, 12), {
          page: 3,
          total: 100,
        });
        const steps = history.length;
        const data = await openAdd();
        data.save(kind.payload).subscribe();
        post(99);
        await h.settle();
        const req = h.get({ page: 1, sort: 'title-desc' });
        expect(h.path).toBe(url());
        expect(history.length).toBe(steps);
        await h.reply(req, range(1, 12), { total: 101 });
      });

      it('добавление на первой странице: один GET той же страницы', async () => {
        await loadFirst();
        const data = await openAdd();
        data.save(kind.payload).subscribe();
        post(99);
        await h.settle();
        await h.reply(h.get({ page: 1 }), range(1, 12), { total: 101 });
        h.noGet();
      });

      it('правка: один GET текущей страницы', async () => {
        await h.load(range(25, 12), { page: 3, total: 100 }, url('?page=3'));
        await h.click(h.button(kind.editLabel(25)));
        const data = h.dialogData<{ save: (v: unknown) => import('rxjs').Observable<unknown> }>();
        data.save(kind.payload).subscribe();
        h.http
          .expectOne((r) => r.method === 'PUT' && r.url === kind.recordUrl(25))
          .flush({ id: 'i25', ...kind.payload });
        await h.settle();
        await h.reply(h.get({ page: 3 }), range(25, 12), { page: 3, total: 100 });
        h.noGet();
        expect(h.path).toBe(url('?page=3'));
      });

      it('удаление: один GET текущей страницы', async () => {
        await h.load(range(25, 12), { page: 3, total: 100 }, url('?page=3'));
        await h.click(deleteButton(25));
        h.http
          .expectOne((r) => r.method === 'DELETE' && r.url === kind.recordUrl(25))
          .flush({ success: true });
        await h.settle();
        await h.reply(h.get({ page: 3 }), range(26, 12), { page: 3, total: 99 });
        h.noGet();
        expect(h.success).toHaveBeenCalledOnce();
      });

      it('удаление последней записи на странице: показана последняя существующая, адрес исправлен', async () => {
        await h.load([13], { page: 2, total: 13 }, url('?page=2'));
        await h.click(deleteButton(13));
        h.http.expectOne((r) => r.method === 'DELETE').flush({ success: true });
        await h.settle();
        const steps = history.length;
        await h.reply(h.get({ page: 2 }), range(1, 12), { page: 1, total: 12 });
        h.noGet();
        expect(h.path).toBe(url());
        expect(history.length).toBe(steps);
        expect(h.labels).toHaveLength(12);
      });

      it('ошибка операции: GET не уходит', async () => {
        await h.load(range(1, 3), { total: 3 });
        const data = await openAdd();
        data.save(kind.payload).subscribe({ error: () => undefined });
        h.http
          .expectOne((r) => r.method === 'POST' && r.url === kind.createUrl)
          .flush(null, { status: 500, statusText: 'x' });
        await h.click(deleteButton(1));
        h.http
          .expectOne((r) => r.method === 'DELETE')
          .flush(null, { status: 500, statusText: 'x' });
        await h.settle();
        h.noGet();
        expect(h.error).toHaveBeenCalledOnce();
        expect(h.success).not.toHaveBeenCalled();
      });

      it('операция сохранилась, а GET упал: snackbar остаётся, вместо списка ошибка с Retry', async () => {
        await h.load(range(1, 3), { total: 3 });
        await h.click(deleteButton(1));
        h.http.expectOne((r) => r.method === 'DELETE').flush({ success: true });
        await h.settle();
        await h.fail(h.get());
        expect(h.success).toHaveBeenCalledOnce();
        expect(h.results.textContent).toContain(`Couldn't load ${kind.many}`);
        expect(h.status).toBe(`Could not load ${kind.many}`);
        await h.click(h.button('Retry'));
        await h.reply(h.get(), [2, 3], { total: 2 });
        expect(h.labels).toHaveLength(2);
      });

      it('ответ операции после ухода со страницы: snackbar, но GET не уходит', async () => {
        await h.load(range(1, 3), { total: 3 });
        const data = await openAdd();
        data.save(kind.payload).subscribe();
        await h.harness.navigateByUrl('/other');
        await h.settle();
        post(99);
        await h.settle();
        h.noGet();
        expect(h.success).toHaveBeenCalledWith(expect.stringContaining('added'));
      });

      it('страницу того же списка успели открыть снова: список перезапрашивается', async () => {
        await h.load(range(1, 3), { total: 3 });
        const data = await openAdd();
        data.save(kind.payload).subscribe();
        await h.harness.navigateByUrl('/other');
        await h.enter();
        const first = h.get();
        post(99);
        // Ответ записи отменил прежний запрос и отправил новый.
        expect(first.cancelled).toBe(true);
        await h.reply(h.get(), range(1, 4), { total: 4 });
        expect(h.labels).toHaveLength(4);
      });

      it('«Add …» доступна при загрузке и при ошибке', async () => {
        await h.enter();
        expect(h.button(kind.addText).disabled).toBe(false);
        await h.fail(h.get());
        expect(h.button(kind.addText).disabled).toBe(false);
      });
    });

    describe('поиск', () => {
      const found = (n: number, query = 'pass') =>
        h.reply(h.get({ page: 1, q: query }), range(1, n), { total: n });

      it('новый запрос открывает первую страницу найденного; страницы найденного адрес не меняют', async () => {
        await h.load(range(25, 12), { page: 3, total: 100 }, url('?page=3'));
        await h.applySearch('pass');
        await h.reply(h.get({ page: 1, q: 'pass' }), range(1, 12), { total: 30 });
        expect(h.path).toBe(url('?page=3'));
        await h.click(h.pageButton(2));
        expect(h.path).toBe(url('?page=3'));
        await h.reply(h.get({ page: 2, q: 'pass' }), range(13, 12), { page: 2, total: 30 });
        expect(h.pageButton(2).getAttribute('aria-current')).toBe('page');
        await h.applySearch('pas');
        await h.reply(h.get({ page: 1, q: 'pas' }), range(1, 12), { total: 30 });
        expect(h.pageButton(1).getAttribute('aria-current')).toBe('page');
        expect(history.length).toBeGreaterThan(0);
      });

      it('повтор того же поиска после очистки открывает первую страницу найденного', async () => {
        await h.load(range(1, 12), { total: 100 });
        await h.applySearch('word 1');
        await h.reply(h.get({ page: 1, q: 'word 1' }), range(1, 12), { total: 30 });
        await h.click(h.pageButton(2));
        await h.reply(h.get({ page: 2, q: 'word 1' }), range(13, 12), { page: 2, total: 30 });
        h.search.clear();
        await h.settle();
        await h.reply(h.get({ page: 1, q: null }), range(1, 12), { total: 100 });
        await h.applySearch('word 1');
        await h.reply(h.get({ page: 1, q: 'word 1' }), range(1, 12), { total: 30 });
      });

      it('очистка шлёт GET страницы из адреса', async () => {
        await h.load(range(25, 12), { page: 3, total: 100 }, url('?page=3'));
        await h.applySearch('pass');
        await found(5);
        h.search.clear();
        await h.settle();
        await h.reply(h.get({ page: 3, q: null }), range(25, 12), { page: 3, total: 100 });
        h.noGet();
        expect(h.path).toBe(url('?page=3'));
      });

      it('порядок сменили во время поиска: очистка открывает первую страницу и убирает page из адреса', async () => {
        await h.load(range(25, 12), { page: 3, total: 100 }, url('?page=3'));
        await h.applySearch('pass');
        await found(30);
        await h.choose('title-asc');
        await h.reply(h.get({ page: 1, sort: 'title-asc', q: 'pass' }), range(1, 12), {
          total: 30,
        });
        expect(h.path).toBe(url('?page=3'));
        h.search.clear();
        await h.settle();
        const steps = history.length;
        await h.reply(h.get({ page: 1, sort: 'title-asc', q: null }), range(1, 12), { total: 100 });
        h.noGet();
        expect(h.path).toBe(url());
        expect(history.length).toBe(steps);
      });

      it('«Назад» во время поиска сбрасывает запрос и открывает страницу из адреса', async () => {
        await loadFirst();
        await h.click(h.pageButton(2));
        await h.reply(h.get({ page: 2 }), range(13, 12), { page: 2, total: 100 });
        await h.applySearch('pass');
        await found(5);
        await h.back();
        expect(h.search.query()).toBe('');
        await h.reply(h.get({ page: 1, q: null }), range(1, 12), { total: 100 });
        h.noGet();
        expect(h.path).toBe(url());
      });

      it('правка и удаление при поиске перезапрашивают найденное с тем же запросом и страницей', async () => {
        await h.load(range(1, 12), { total: 100 });
        await h.applySearch('pass');
        await h.reply(h.get({ q: 'pass' }), range(1, 12), { total: 30 });
        await h.click(h.pageButton(2));
        await h.reply(h.get({ page: 2, q: 'pass' }), range(13, 12), { page: 2, total: 30 });
        await h.click(h.button(kind.editLabel(13)));
        h.dialogData<{ save: (v: unknown) => import('rxjs').Observable<unknown> }>()
          .save(kind.payload)
          .subscribe();
        h.http.expectOne((r) => r.method === 'PUT').flush({ id: 'i13', ...kind.payload });
        await h.settle();
        await h.reply(h.get({ page: 2, q: 'pass' }), range(13, 12), { page: 2, total: 30 });
        await h.click(h.q<HTMLElement>(`button[aria-label="${kind.deleteLabel(13)}"]`)!);
        h.http.expectOne((r) => r.method === 'DELETE').flush({ success: true });
        await h.settle();
        await h.reply(h.get({ page: 2, q: 'pass' }), range(14, 11), { page: 2, total: 29 });
      });

      it('добавление при поиске: первая страница найденного с тем же запросом', async () => {
        await h.load(range(1, 12), { total: 100 });
        await h.applySearch('pass');
        await h.reply(h.get({ q: 'pass' }), range(1, 12), { total: 30 });
        await h.click(h.pageButton(2));
        await h.reply(h.get({ page: 2, q: 'pass' }), range(13, 12), { page: 2, total: 30 });
        await h.click(h.button(kind.addText));
        h.dialogData<{ save: (v: unknown) => import('rxjs').Observable<unknown> }>()
          .save(kind.payload)
          .subscribe();
        h.http.expectOne((r) => r.method === 'POST').flush({ id: 'i99', ...kind.payload });
        await h.settle();
        await h.reply(h.get({ page: 1, q: 'pass' }), range(1, 12), { total: 31 });
        h.noGet();
      });

      it('спецсимволы запроса (&, +, #) доходят до API без искажений', async () => {
        await h.load(range(1, 3), { total: 3 });
        await h.applySearch('a&b+c#d');
        const req = h.get({ q: 'a&b+c#d' });
        expect(req.request.urlWithParams).toContain('q=a%26b%2Bc%23d');
        await h.reply(req, [1], { total: 1 });
      });

      it('запрос уходит без пробелов по краям (trim — в SearchService)', async () => {
        await h.load(range(1, 3), { total: 3 });
        await h.applySearch('  pass  ');
        await h.reply(h.get({ q: 'pass' }), [1], { total: 1 });
      });

      it('ответ старого запроса после нового не меняет список: прежний запрос отменён', async () => {
        await h.load(range(1, 3), { total: 3 });
        await h.applySearch('ab');
        const first = h.get({ q: 'ab' });
        await h.applySearch('abc');
        expect(first.cancelled).toBe(true);
        await h.reply(h.get({ q: 'abc' }), [2], { total: 1 });
        expect(h.labels).toHaveLength(1);
        expect(h.status).toBe(`1 ${kind.one} found`);
      });

      it('ничего не найдено: плашка «No … match "…"» без кнопки, а не «No … yet»', async () => {
        await h.load(range(1, 3), { total: 3 });
        await h.applySearch('zzz');
        await h.reply(h.get({ q: 'zzz' }), [], { total: 0 });
        expect(h.results.textContent).toContain(`No ${kind.many} match "zzz"`);
        expect(h.results.textContent).not.toContain('yet');
        expect(h.results.querySelector('button')).toBeNull();
        expect(h.status).toBe(`No ${kind.many} found`);
        expect(h.q('app-sort-bar')).toBeNull();
      });

      it('ошибка поиска: сообщение, Retry повторяет тот же запрос, фокус на #results', async () => {
        await h.load(range(1, 3), { total: 3 });
        await h.applySearch('pass');
        await h.fail(h.get({ q: 'pass' }));
        expect(h.results.textContent).toContain(`Couldn't search ${kind.many}`);
        expect(h.status).toBe(`Could not search ${kind.many}`);
        await h.click(h.button('Retry'));
        expect(h.status).toBe(`Searching ${kind.many}`);
        expect(document.activeElement).toBe(h.results);
        await h.reply(h.get({ q: 'pass' }), [1], { total: 1 });
        expect(h.status).toBe(`1 ${kind.one} found`);
      });

      it('уход со страницы отменяет идущий поиск', async () => {
        await h.load(range(1, 3), { total: 3 });
        await h.applySearch('pass');
        const req = h.get({ q: 'pass' });
        await h.harness.navigateByUrl('/other');
        await h.settle();
        expect(req.cancelled).toBe(true);
      });

      it('строка «Results for»: только при запросе, остаётся при ошибке, «Clear» очищает и фокусирует #results', async () => {
        await h.load(range(1, 3), { total: 3 });
        expect(h.el.textContent).not.toContain('Results for');
        await h.applySearch('pass');
        await h.fail(h.get({ q: 'pass' }));
        const row = h.q('div.md\\:hidden')!;
        expect(row.textContent).toContain('Results for "pass"');
        await h.click(h.button('Clear search'));
        expect(h.search.query()).toBe('');
        expect(document.activeElement).toBe(h.results);
        await h.reply(h.get({ q: null }), range(1, 3), { total: 3 });
      });

      it('число при поиске — «N found», пока вместо списка спиннер поиска — пусто', async () => {
        await h.load(range(1, 12), { total: 100 });
        vi.useFakeTimers(FAKE_TIMERS);
        await h.applySearch('pass');
        await vi.advanceTimersByTimeAsync(200);
        await h.settle();
        expect(h.q('app-sort-bar p')!.textContent!.trim()).toBe('');
        expect(h.select).not.toBeNull();
        expect(h.pagerNav).toBeNull();
        await h.reply(h.get({ q: 'pass' }), range(1, 7), { total: 7 });
        expect(h.q('app-sort-bar p')!.textContent!.trim()).toBe('7 found');
      });
    });

    describe('спиннер: прежний вид до 200 мс', () => {
      it('смена страницы: до 200 мс прежний список, потом спиннер; строка и переключатель на месте и доступны', async () => {
        await loadFirst();
        vi.useFakeTimers(FAKE_TIMERS);
        await h.click(h.pageButton(2));
        await vi.advanceTimersByTimeAsync(199);
        await h.settle();
        expect(h.q('mat-spinner')).toBeNull();
        expect(h.labels).toHaveLength(12);
        await vi.advanceTimersByTimeAsync(1);
        await h.settle();
        expect(h.results.textContent).toContain(`Loading ${kind.many}…`);
        expect(h.q('app-sort-bar p')!.textContent!.trim()).toBe(`100 ${kind.many}`);
        expect(h.select!.disabled).toBe(false);
        expect(h.pagerNav).not.toBeNull();
        expect(h.results.contains(h.select)).toBe(false);
        expect(h.results.contains(h.pagerNav)).toBe(false);
        await h.reply(h.get({ page: 2 }), range(13, 12), { page: 2, total: 100 });
        expect(h.q('mat-spinner')).toBeNull();
      });

      it('быстрый ответ: без спиннера', async () => {
        await loadFirst();
        vi.useFakeTimers(FAKE_TIMERS);
        await h.click(h.pageButton(2));
        await h.reply(h.get({ page: 2 }), range(13, 12), { page: 2, total: 100 });
        await vi.advanceTimersByTimeAsync(500);
        await h.settle();
        expect(h.q('mat-spinner')).toBeNull();
      });

      it('поиск: до 200 мс прежний вид, потом «Searching …»', async () => {
        await loadFirst();
        vi.useFakeTimers(FAKE_TIMERS);
        await h.applySearch('pass');
        await vi.advanceTimersByTimeAsync(199);
        await h.settle();
        expect(h.labels).toHaveLength(12);
        expect(h.status).toBe(`Searching ${kind.many}`);
        await vi.advanceTimersByTimeAsync(1);
        await h.settle();
        expect(h.results.textContent).toContain(`Searching ${kind.many}…`);
        await h.reply(h.get({ q: 'pass' }), [1], { total: 1 });
      });

      it('старая плашка «No … match» держится до ответа, новый запрос в неё не попадает', async () => {
        await h.load(range(1, 3), { total: 3 });
        await h.applySearch('zzz');
        await h.reply(h.get({ q: 'zzz' }), [], { total: 0 });
        vi.useFakeTimers(FAKE_TIMERS);
        await h.applySearch('yyy');
        await vi.advanceTimersByTimeAsync(150);
        await h.settle();
        expect(h.results.textContent).toContain('No ' + kind.many + ' match "zzz"');
        expect(h.results.textContent).not.toContain('yyy');
        await h.reply(h.get({ q: 'yyy' }), [], { total: 0 });
        expect(h.results.textContent).toContain('"yyy"');
      });

      it('очистка до 200 мс: спиннер не появится', async () => {
        await h.load(range(1, 3), { total: 3 });
        await h.applySearch('pass');
        await h.reply(h.get({ q: 'pass' }), [1], { total: 1 });
        vi.useFakeTimers(FAKE_TIMERS);
        h.search.clear();
        await h.settle();
        await vi.advanceTimersByTimeAsync(150);
        await h.reply(h.get({ q: null }), range(1, 3), { total: 3 });
        await vi.advanceTimersByTimeAsync(500);
        await h.settle();
        expect(h.q('mat-spinner')).toBeNull();
      });
    });

    describe('строка и переключатель', () => {
      it('строки нет, пока total не приходил: первая загрузка и первая ошибка', async () => {
        await h.enter();
        expect(h.q('app-sort-bar')).toBeNull();
        expect(h.q('mat-spinner')).not.toBeNull();
        await h.fail(h.get());
        expect(h.q('app-sort-bar')).toBeNull();
        expect(h.pagerNav).toBeNull();
        expect(h.results.textContent).toContain('Retry');
      });

      it('при total 0 строки нет, о пустоте говорит плашка', async () => {
        await h.load([], { total: 0 });
        expect(h.q('app-sort-bar')).toBeNull();
        expect(h.results.textContent).toContain(`No ${kind.many} yet`);
      });

      it('строка и переключатель вне #results: при ошибке после загрузки выбор на месте и не отключён', async () => {
        await loadFirst();
        await h.click(h.pageButton(2));
        await h.fail(h.get({ page: 2 }));
        expect(h.results.textContent).toContain('Retry');
        expect(h.select).not.toBeNull();
        expect(h.select!.disabled).toBe(false);
        expect(h.results.contains(h.select)).toBe(false);
        expect(h.pagerNav).not.toBeNull();
        expect(h.pageButton(2).getAttribute('aria-current')).toBe('page');
      });

      it('смена порядка не отнимает фокус у выбора, ничего не прокручивается и не переносится', async () => {
        await loadFirst();
        h.select!.focus();
        h.main.scrollTop = 120;
        await h.choose('title-asc');
        expect(document.activeElement).toBe(h.select);
        await h.reply(h.get({ sort: 'title-asc' }), range(1, 12), { total: 100 });
        expect(document.activeElement).toBe(h.select);
        expect(h.main.scrollTop).toBe(120);
      });

      it('число: «N cards / categories» и единственное число', async () => {
        await h.load([1, 2], { total: 57 });
        expect(h.q('app-sort-bar p')!.textContent!.trim()).toBe(`57 ${kind.many}`);
      });

      it('строка и переключатель при спиннере остаются доступными для следующего клика', async () => {
        await loadFirst();
        vi.useFakeTimers(FAKE_TIMERS);
        await h.click(h.pageButton(2));
        await vi.advanceTimersByTimeAsync(200);
        await h.settle();
        const second = h.get({ page: 2 });
        await h.click(h.pageButton(3));
        expect(second.cancelled).toBe(true);
        await h.reply(h.get({ page: 3 }), range(25, 12), { page: 3, total: 100 });
      });
    });

    describe('прокрутка и фокус', () => {
      it('после клика по странице main прокручен в начало, фокус на #results', async () => {
        await loadFirst();
        h.main.scrollTop = 300;
        const button = h.pageButton(2);
        button.focus();
        await h.click(button);
        expect(document.activeElement).toBe(button);
        expect(h.main.scrollTop).toBe(300);
        await h.reply(h.get({ page: 2 }), range(13, 12), { page: 2, total: 100 });
        expect(h.main.scrollTop).toBe(0);
        expect(document.activeElement).toBe(h.results);
      });

      it('фокус, ушедший на другой элемент, не отбирается; прокрутка всё равно в начало', async () => {
        await loadFirst();
        h.main.scrollTop = 300;
        const button = h.pageButton(2);
        button.focus();
        await h.click(button);
        const add = h.button(kind.addText);
        add.focus();
        await h.reply(h.get({ page: 2 }), range(13, 12), { page: 2, total: 100 });
        expect(document.activeElement).toBe(add);
        expect(h.main.scrollTop).toBe(0);
      });

      it('ошибка страницы: фокус остаётся на кнопке, плашка с Retry', async () => {
        await loadFirst();
        const button = h.pageButton(2);
        button.focus();
        await h.click(button);
        await h.fail(h.get({ page: 2 }));
        expect(document.activeElement).toBe(button);
      });

      it('«Назад» меняет страницу: только прокрутка в начало, фокус не трогаем', async () => {
        await loadFirst();
        await h.click(h.pageButton(2));
        await h.reply(h.get({ page: 2 }), range(13, 12), { page: 2, total: 100 });
        h.main.scrollTop = 300;
        const add = h.button(kind.addText);
        add.focus();
        await h.back();
        await h.reply(h.get({ page: 1 }), range(1, 12), { total: 100 });
        expect(h.main.scrollTop).toBe(0);
        expect(document.activeElement).toBe(add);
      });

      it('Retry: фокус на #results', async () => {
        await h.enter();
        await h.fail(h.get());
        h.button('Retry').focus();
        await h.click(h.button('Retry'));
        expect(document.activeElement).toBe(h.results);
        await h.reply(h.get(), range(1, 3), { total: 3 });
      });

      it('спиннер вместо списка не оставляет фокус в body: фокус из строки уходит на #results', async () => {
        await loadFirst();
        vi.useFakeTimers(FAKE_TIMERS);
        const row = h.q<HTMLElement>(kind.focusSelector(1))!;
        row.focus();
        await h.click(h.pageButton(2));
        await vi.advanceTimersByTimeAsync(200);
        await h.settle();
        expect(h.q('mat-spinner')).not.toBeNull();
        expect(document.activeElement).toBe(h.results);
        await h.reply(h.get({ page: 2 }), range(13, 12), { page: 2, total: 100 });
      });

      it('поиск скрыл переключатель вместе с фокусом: фокус на #results', async () => {
        await loadFirst();
        vi.useFakeTimers(FAKE_TIMERS);
        const button = h.pageButton(2);
        button.focus();
        await h.applySearch('pass');
        await vi.advanceTimersByTimeAsync(200);
        await h.settle();
        expect(h.pagerNav).toBeNull();
        expect(document.activeElement).toBe(h.results);
        await h.reply(h.get({ q: 'pass' }), [1], { total: 1 });
      });
    });

    describe('фокус после операций', () => {
      const del = async (n: number) => {
        const button = h.q<HTMLButtonElement>(`button[aria-label="${kind.deleteLabel(n)}"]`)!;
        button.focus();
        await h.click(button);
        h.http.expectOne((r) => r.method === 'DELETE').flush({ success: true });
        await h.settle();
      };

      it('удаление: запись, занявшая индекс удалённой', async () => {
        await h.load([1, 2, 3], { total: 3 });
        await del(2);
        await h.reply(h.get(), [1, 3], { total: 2 });
        expect(document.activeElement).toBe(h.q(kind.focusSelector(3)));
      });

      it('удалена последняя на странице: предыдущая запись', async () => {
        await h.load([1, 2, 3], { total: 3 });
        await del(3);
        await h.reply(h.get(), [1, 2], { total: 2 });
        expect(document.activeElement).toBe(h.q(kind.focusSelector(2)));
      });

      it('список опустел: «Add …»', async () => {
        await h.load([1], { total: 1 });
        await del(1);
        await h.reply(h.get(), [], { total: 0 });
        expect(document.activeElement).toBe(h.button(kind.addText));
      });

      it('страница опустела и сменилась: фокус на #results', async () => {
        await h.load([13], { page: 2, total: 13 }, url('?page=2'));
        await del(13);
        await h.reply(h.get({ page: 2 }), range(1, 12), { page: 1, total: 12 });
        expect(document.activeElement).toBe(h.results);
      });

      it('удаление последнего найденного: фокус на #results', async () => {
        await h.load([1, 2, 3], { total: 3 });
        await h.applySearch('xx');
        await h.reply(h.get({ q: 'xx' }), [1], { total: 1 });
        await del(1);
        await h.reply(h.get({ q: 'xx' }), [], { total: 0 });
        expect(document.activeElement).toBe(h.results);
      });

      it('удаление со спиннером перезапроса: фокус не теряется в body, потом на нужной записи', async () => {
        await h.load([1, 2, 3], { total: 3 });
        vi.useFakeTimers(FAKE_TIMERS);
        await del(2);
        await vi.advanceTimersByTimeAsync(200);
        await h.settle();
        expect(document.activeElement).toBe(h.results);
        await h.reply(h.get(), [1, 3], { total: 2 });
        expect(document.activeElement).toBe(h.q(kind.focusSelector(3)));
      });

      it('ошибка перезапроса после удаления: фокус остаётся там, где был, Retry фокус не получает', async () => {
        await h.load([1, 2, 3], { total: 3 });
        h.button(kind.addText).focus();
        await h.click(h.q<HTMLButtonElement>(`button[aria-label="${kind.deleteLabel(2)}"]`)!);
        h.http.expectOne((r) => r.method === 'DELETE').flush({ success: true });
        await h.settle();
        h.button(kind.addText).focus();
        await h.fail(h.get());
        expect(document.activeElement).toBe(h.button(kind.addText));
      });

      it('правка: фокус на «Edit …» этой записи, если после перезапроса он в body', async () => {
        await h.load([1, 2, 3], { total: 3 });
        await h.click(h.button(kind.editLabel(2)));
        h.dialogData<{ save: (v: unknown) => import('rxjs').Observable<unknown> }>()
          .save(kind.payload)
          .subscribe();
        h.http.expectOne((r) => r.method === 'PUT').flush({ id: 'i2', ...kind.payload });
        await h.settle();
        (document.activeElement as HTMLElement | null)?.blur();
        await h.reply(h.get(), [1, 2, 3], { total: 3 });
        const edit = h.button(kind.editLabel(2));
        expect(document.activeElement).toBe(edit);
      });

      it('правка: запись ушла со страницы — фокус на #results', async () => {
        await h.load([1, 2, 3], { total: 3 });
        await h.click(h.button(kind.editLabel(2)));
        h.dialogData<{ save: (v: unknown) => import('rxjs').Observable<unknown> }>()
          .save(kind.payload)
          .subscribe();
        h.http.expectOne((r) => r.method === 'PUT').flush({ id: 'i2', ...kind.payload });
        await h.settle();
        (document.activeElement as HTMLElement | null)?.blur();
        await h.reply(h.get(), [1, 3], { total: 2 });
        expect(document.activeElement).toBe(h.results);
      });

      it('добавление фокус не трогает', async () => {
        await h.load([1, 2, 3], { total: 3 });
        const add = h.button(kind.addText);
        add.focus();
        await h.click(add);
        h.dialogData<{ save: (v: unknown) => import('rxjs').Observable<unknown> }>()
          .save(kind.payload)
          .subscribe();
        h.http.expectOne((r) => r.method === 'POST').flush({ id: 'i9', ...kind.payload });
        await h.settle();
        await h.reply(h.get(), [1, 2, 3, 9], { total: 4 });
        expect(document.activeElement).toBe(add);
      });

      it('операция во время идущего запроса страницы: перезапрашивается страница, на которую кликнули', async () => {
        await loadFirst();
        await h.click(h.pageButton(4));
        const clicked = h.get({ page: 4 });
        await h.click(h.button(kind.editLabel(1)));
        h.dialogData<{ save: (v: unknown) => import('rxjs').Observable<unknown> }>()
          .save(kind.payload)
          .subscribe();
        h.http.expectOne((r) => r.method === 'PUT').flush({ id: 'i1', ...kind.payload });
        await h.settle();
        expect(clicked.cancelled).toBe(true);
        h.main.scrollTop = 200;
        const button = h.pageButton(4);
        button.focus();
        await h.reply(h.get({ page: 4 }), range(37, 12), { page: 4, total: 100 });
        expect(h.main.scrollTop).toBe(0);
        expect(h.pageButton(4).getAttribute('aria-current')).toBe('page');
      });
    });

    describe('live-регион', () => {
      it('итог с числом и страницей из ответа', async () => {
        await loadFirst();
        expect(h.status).toBe(`100 ${kind.many} loaded, page 1 of 9`);
        await h.click(h.pageButton(3));
        expect(h.status).toBe(`Loading ${kind.many}`);
        await h.reply(h.get({ page: 3 }), range(25, 12), { page: 3, total: 100 });
        expect(h.status).toBe(`100 ${kind.many} loaded, page 3 of 9`);
      });

      it('одна страница: без номера; единственное число', async () => {
        await h.load([1], { total: 1 });
        expect(h.status).toBe(`1 ${kind.one} loaded`);
      });

      it('страница за концом объявляется своим настоящим номером', async () => {
        await h.enter(url('?page=12'));
        await h.reply(h.get({ page: 12 }), range(97, 4), { page: 9, total: 100 });
        expect(h.status).toBe(`100 ${kind.many} loaded, page 9 of 9`);
      });

      it('смена порядка: «Sorting …» между двумя итогами, одинаковый итог объявляется снова', async () => {
        await loadFirst();
        await h.choose('title-asc');
        expect(h.status).toBe(`Sorting ${kind.many}`);
        await h.reply(h.get({ sort: 'title-asc' }), range(1, 12), { total: 100 });
        expect(h.status).toBe(`100 ${kind.many} loaded, page 1 of 9`);
      });

      it('очистка поиска — «Loading …»; поиск — «Searching …» и итоги', async () => {
        await h.load(range(1, 3), { total: 3 });
        await h.applySearch('xx');
        expect(h.status).toBe(`Searching ${kind.many}`);
        await h.reply(h.get({ q: 'xx' }), range(1, 12), { total: 30 });
        expect(h.status).toBe(`30 ${kind.many} found, page 1 of 3`);
        h.search.clear();
        await h.settle();
        expect(h.status).toBe(`Loading ${kind.many}`);
        await h.reply(h.get({ q: null }), range(1, 3), { total: 3 });
        expect(h.status).toBe(`3 ${kind.many} loaded`);
      });

      it('записей нет: «No … yet»; ошибка: «Could not load …»', async () => {
        await h.enter();
        await h.fail(h.get());
        expect(h.status).toBe(`Could not load ${kind.many}`);
        await h.click(h.button('Retry'));
        await h.reply(h.get(), [], { total: 0 });
        expect(h.status).toBe(`No ${kind.many} yet`);
      });

      it('перезапрос после операции: регион очищается с уходом запроса и остаётся пустым, даже при спиннере и после ответа', async () => {
        await h.load([1, 2, 3], { total: 3 });
        vi.useFakeTimers(FAKE_TIMERS);
        await h.click(h.q<HTMLButtonElement>(`button[aria-label="${kind.deleteLabel(2)}"]`)!);
        h.http.expectOne((r) => r.method === 'DELETE').flush({ success: true });
        await h.settle();
        expect(h.status).toBe('');
        await vi.advanceTimersByTimeAsync(200);
        await h.settle();
        expect(h.q('mat-spinner')).not.toBeNull();
        expect(h.status).toBe('');
        await h.reply(h.get(), [1, 3], { total: 2 });
        expect(h.status).toBe('');
      });

      it('ошибка перезапроса после операции объявляется', async () => {
        await h.load([1, 2, 3], { total: 3 });
        await h.click(h.q<HTMLButtonElement>(`button[aria-label="${kind.deleteLabel(2)}"]`)!);
        h.http.expectOne((r) => r.method === 'DELETE').flush({ success: true });
        await h.settle();
        await h.fail(h.get());
        expect(h.status).toBe(`Could not load ${kind.many}`);
      });
    });
  });
}
void TestBed;
