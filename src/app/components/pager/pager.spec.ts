import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Pager, PageSlot, pageSlots } from './pager';

// «…» в таблице спеки — 'gap'.
const g = 'gap';

describe('pageSlots', () => {
  const cases: [number, number, PageSlot[]][] = [
    [2, 1, [1, 2]],
    [2, 2, [1, 2]],
    [5, 3, [1, 2, 3, 4, 5]],
    [7, 7, [1, 2, 3, 4, 5, 6, 7]],
    [9, 1, [1, 2, 3, 4, 5, g, 9]],
    [9, 4, [1, 2, 3, 4, 5, g, 9]],
    [9, 5, [1, g, 4, 5, 6, g, 9]],
    [9, 6, [1, g, 5, 6, 7, 8, 9]],
    [9, 9, [1, g, 5, 6, 7, 8, 9]],
    [20, 1, [1, 2, 3, 4, 5, g, 20]],
    [20, 10, [1, g, 9, 10, 11, g, 20]],
    [20, 20, [1, g, 16, 17, 18, 19, 20]],
  ];

  it.each(cases)('P=%i, c=%i', (pages, current, expected) => {
    expect(pageSlots(current, pages)).toEqual(expected);
  });

  it('P=8: многоточие скрывает не меньше двух страниц и слотов не больше 7', () => {
    for (let c = 1; c <= 8; c++) {
      const slots = pageSlots(c, 8);
      expect(slots.length).toBeLessThanOrEqual(7);
      const nums = slots.filter((s): s is number => s !== g);
      for (let i = 0; i < nums.length - 1; i++) {
        if (slots[slots.indexOf(nums[i]) + 1] === g) {
          expect(nums[i + 1] - nums[i]).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it('для любых P ≥ 8 и c: 7 слотов, текущая внутри, первая и последняя на месте', () => {
    for (const pages of [8, 9, 12, 100, 99999]) {
      for (const c of [1, 2, 4, 5, Math.ceil(pages / 2), pages - 3, pages - 2, pages]) {
        const slots = pageSlots(c, pages);
        expect(slots).toHaveLength(7);
        expect(slots[0]).toBe(1);
        expect(slots[6]).toBe(pages);
        expect(slots).toContain(c);
      }
    }
  });
});

describe('Pager', () => {
  let fixture: ComponentFixture<Pager>;
  let emitted: number[];

  const el = () => fixture.nativeElement as HTMLElement;
  const lists = () => Array.from(el().querySelectorAll<HTMLElement>('ul'));
  const wide = () => lists()[0];
  const narrow = () => lists()[1];
  const btn = (root: HTMLElement, name: string) =>
    root.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
  const setInputs = (page: number, pages: number) => {
    fixture.componentRef.setInput('page', page);
    fixture.componentRef.setInput('pages', pages);
    fixture.detectChanges();
  };
  const create = (page: number, pages: number) => {
    fixture = TestBed.createComponent(Pager);
    document.body.appendChild(fixture.nativeElement);
    emitted = [];
    fixture.componentInstance.pageChange.subscribe((p) => emitted.push(p));
    setInputs(page, pages);
  };

  afterEach(() => fixture.nativeElement.remove());

  describe('разметка и доступность', () => {
    it('при pages < 2 ничего не рисует', () => {
      create(1, 1);
      expect(el().querySelector('nav')).toBeNull();
      setInputs(1, 0);
      expect(el().querySelector('nav')).toBeNull();
      setInputs(1, 2);
      expect(el().querySelector('nav')).not.toBeNull();
    });

    it('nav «Pagination», два списка с role=list, все кнопки type=button', () => {
      create(3, 9);
      const nav = el().querySelector('nav')!;
      expect(nav.getAttribute('aria-label')).toBe('Pagination');
      expect(lists()).toHaveLength(2);
      lists().forEach((ul) => expect(ul.getAttribute('role')).toBe('list'));
      el()
        .querySelectorAll('button')
        .forEach((b) => expect(b.type).toBe('button'));
    });

    it('переключение рядов — по ширине контейнера main (30rem = 480 px), а не окна', () => {
      create(3, 9);
      expect(wide().classList.contains('hidden')).toBe(true);
      expect(wide().classList.contains('@min-[30rem]:flex')).toBe(true);
      expect(narrow().classList.contains('@min-[30rem]:hidden')).toBe(true);
      // Окно и панель помощника больше не влияют на выбор ряда.
      expect(wide().classList.contains('md:flex')).toBe(false);
      expect(narrow().classList.contains('md:hidden')).toBe(false);
    });

    it('номера «Page N», текущий с aria-current="page", многоточие aria-hidden', () => {
      create(5, 9);
      const labels = Array.from(wide().querySelectorAll('button')).map((b) =>
        b.getAttribute('aria-label'),
      );
      expect(labels).toEqual([
        'Previous page',
        'Page 1',
        'Page 4',
        'Page 5',
        'Page 6',
        'Page 9',
        'Next page',
      ]);
      const current = wide().querySelectorAll('[aria-current="page"]');
      expect(current).toHaveLength(1);
      expect(current[0].getAttribute('aria-label')).toBe('Page 5');
      const gaps = wide().querySelectorAll('li[aria-hidden="true"]');
      expect(gaps).toHaveLength(2);
      gaps.forEach((li) => expect(li.textContent!.trim()).toBe('…'));
    });

    it('текст в номерах и многоточие в порядке спеки', () => {
      create(5, 9);
      const text = Array.from(wide().querySelectorAll('li'))
        .map((li) => li.textContent!.trim())
        .filter(Boolean);
      expect(text).toEqual(['1', '…', '4', '5', '6', '…', '9']);
    });

    it('узкий ряд: «Page 3 of 9» с sr-only «Page »', () => {
      create(3, 9);
      const li = narrow().querySelectorAll('li')[1];
      expect(li.querySelector('.sr-only')!.textContent).toBe('Page ');
      expect(li.textContent!.replace(/\s+/g, ' ').trim()).toBe('Page 3 of 9');
      expect(narrow().querySelectorAll('button')).toHaveLength(2);
      expect(btn(narrow(), 'Previous page')).not.toBeNull();
      expect(btn(narrow(), 'Next page')).not.toBeNull();
    });

    it('стрелки: шеврон aria-hidden, размеры size-11 md:size-10', () => {
      create(3, 9);
      const prev = btn(wide(), 'Previous page');
      expect(prev.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
      expect(prev.classList.contains('size-11')).toBe(true);
      expect(prev.classList.contains('md:size-10')).toBe(true);
    });

    it('стрелка на краю: aria-disabled="true", не disabled; в середине атрибута нет', () => {
      create(1, 9);
      for (const root of [wide(), narrow()]) {
        const prev = btn(root, 'Previous page');
        expect(prev.getAttribute('aria-disabled')).toBe('true');
        expect(prev.disabled).toBe(false);
        expect(btn(root, 'Next page').hasAttribute('aria-disabled')).toBe(false);
      }
      setInputs(9, 9);
      expect(btn(wide(), 'Next page').getAttribute('aria-disabled')).toBe('true');
      expect(btn(wide(), 'Previous page').hasAttribute('aria-disabled')).toBe(false);
      setInputs(4, 9);
      expect(btn(wide(), 'Next page').hasAttribute('aria-disabled')).toBe(false);
    });

    it('текущая страница — вес 600 и Highlight в forced-colors', () => {
      create(2, 5);
      const cur = wide().querySelector<HTMLElement>('[aria-current="page"]')!;
      expect(cur.classList.contains('font-semibold')).toBe(true);
      expect(cur.className).toContain('forced-colors:bg-[Highlight]');
      expect(cur.className).toContain('forced-colors:text-[HighlightText]');
      const other = btn(wide(), 'Page 3');
      expect(other.hasAttribute('aria-current')).toBe(false);
      expect(other.className).not.toContain('Highlight');
    });
  });

  describe('события', () => {
    it('клик по номеру, «Previous page» и «Next page» отдаёт страницу', () => {
      create(3, 9);
      btn(wide(), 'Page 1').click();
      btn(wide(), 'Previous page').click();
      btn(wide(), 'Next page').click();
      btn(narrow(), 'Next page').click();
      btn(narrow(), 'Previous page').click();
      expect(emitted).toEqual([1, 2, 4, 4, 2]);
    });

    it('клик по текущей странице ничего не отдаёт', () => {
      create(3, 9);
      btn(wide(), 'Page 3').click();
      expect(emitted).toEqual([]);
    });

    it('стрелка на краю: клик и Enter ничего не отдают, фокус остаётся', () => {
      create(1, 9);
      const prev = btn(wide(), 'Previous page');
      prev.focus();
      prev.click();
      prev.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(emitted).toEqual([]);
      expect(document.activeElement).toBe(prev);

      setInputs(9, 9);
      btn(wide(), 'Next page').click();
      btn(narrow(), 'Next page').click();
      expect(emitted).toEqual([]);
    });
  });

  describe('фокус', () => {
    it('«Next page» остаётся тем же узлом и в фокусе после смены page', () => {
      create(3, 9);
      const next = btn(wide(), 'Next page');
      next.focus();
      next.click();
      setInputs(4, 9);
      expect(btn(wide(), 'Next page')).toBe(next);
      expect(document.activeElement).toBe(next);
      setInputs(5, 9);
      expect(document.activeElement).toBe(next);
    });

    it('«Previous page» в узком ряду сохраняет фокус', () => {
      create(5, 9);
      const prev = btn(narrow(), 'Previous page');
      prev.focus();
      setInputs(4, 9);
      expect(btn(narrow(), 'Previous page')).toBe(prev);
      expect(document.activeElement).toBe(prev);
    });

    it('стрелка в фокусе доходит до края и остаётся в фокусе', () => {
      create(8, 9);
      const next = btn(wide(), 'Next page');
      next.focus();
      setInputs(9, 9);
      expect(next.getAttribute('aria-disabled')).toBe('true');
      expect(document.activeElement).toBe(next);
    });

    it('номер в фокусе остаётся тем же узлом, если ещё есть в ряду', () => {
      create(5, 9);
      const six = btn(wide(), 'Page 6');
      six.focus();
      setInputs(6, 9);
      expect(btn(wide(), 'Page 6')).toBe(six);
      expect(document.activeElement).toBe(six);
      expect(six.getAttribute('aria-current')).toBe('page');
    });
  });
});
