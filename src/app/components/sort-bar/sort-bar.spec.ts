import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SortOrder } from '../../services/list-page';
import { SortBar } from './sort-bar';

describe('SortBar', () => {
  let fixture: ComponentFixture<SortBar>;
  let emitted: SortOrder[];

  const el = () => fixture.nativeElement as HTMLElement;
  const count = () => el().querySelector('p')!.textContent!.trim();
  const select = () => el().querySelector<HTMLSelectElement>('select')!;
  const set = (inputs: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
  };
  const create = (inputs: Record<string, unknown> = {}) => {
    fixture = TestBed.createComponent(SortBar);
    document.body.appendChild(fixture.nativeElement);
    emitted = [];
    fixture.componentInstance.orderChange.subscribe((o) => emitted.push(o));
    set({ total: 57, sortable: true, unit: 'card', searching: false, order: 'newest', ...inputs });
  };
  const choose = (value: string) => {
    select().value = value;
    select().dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
  };

  afterEach(() => fixture.nativeElement.remove());

  describe('число', () => {
    it.each([
      ['card', 57, '57 cards'],
      ['card', 1, '1 card'],
      ['card', 0, '0 cards'],
      ['category', 12, '12 categories'],
      ['category', 1, '1 category'],
      ['category', 0, '0 categories'],
    ])('%s, %i → «%s»', (unit, total, text) => {
      create({ unit, total });
      expect(count()).toBe(text);
    });

    it('при поиске «N found», в том числе для единицы и нуля', () => {
      create({ searching: true, total: 7 });
      expect(count()).toBe('7 found');
      set({ total: 1 });
      expect(count()).toBe('1 found');
      set({ total: 0, unit: 'category' });
      expect(count()).toBe('0 found');
    });

    it('total null — текст пуст, но абзац (место) остаётся', () => {
      create({ total: null });
      expect(el().querySelector('p')).not.toBeNull();
      expect(count()).toBe('');
    });

    it('класс числа: text-sm text-text-secondary tabular-nums', () => {
      create();
      const cls = el().querySelector('p')!.classList;
      expect(cls.contains('text-sm')).toBe(true);
      expect(cls.contains('text-text-secondary')).toBe(true);
      expect(cls.contains('tabular-nums')).toBe(true);
    });
  });

  describe('выбор порядка', () => {
    it('label for связан с select, имя «Sort by», name=sort', () => {
      create();
      const label = el().querySelector('label')!;
      expect(label.textContent!.trim()).toBe('Sort by');
      expect(label.htmlFor).toBe('sort-order');
      expect(select().id).toBe('sort-order');
      expect(select().name).toBe('sort');
      expect(select().disabled).toBe(false);
    });

    it('три пункта с нужными значениями и текстами (en dash)', () => {
      create();
      const opts = Array.from(select().options).map((o) => [o.value, o.textContent!.trim()]);
      expect(opts).toEqual([
        ['newest', 'Newest first'],
        ['title-asc', 'A–Z'],
        ['title-desc', 'Z–A'],
      ]);
    });

    it('выбор показан при sortable и убран при !sortable; число остаётся', () => {
      create({ sortable: false, total: 1 });
      expect(el().querySelector('select')).toBeNull();
      expect(el().querySelector('label')).toBeNull();
      expect(count()).toBe('1 card');
      set({ sortable: true });
      expect(select()).not.toBeNull();
    });

    it('выбор остаётся при total null, если sortable', () => {
      create({ total: null });
      expect(select()).not.toBeNull();
    });

    it('значение отражает вход order', () => {
      create({ order: 'title-desc' });
      expect(select().value).toBe('title-desc');
      set({ order: 'title-asc' });
      expect(select().value).toBe('title-asc');
    });

    it('шеврон aria-hidden с pointer-events-none, шрифт 16 px (text-base), appearance-none', () => {
      create();
      const svg = el().querySelector('svg')!;
      expect(svg.getAttribute('aria-hidden')).toBe('true');
      expect(svg.classList.contains('pointer-events-none')).toBe(true);
      expect(select().classList.contains('text-base')).toBe(true);
      expect(select().classList.contains('appearance-none')).toBe(true);
    });

    it('контейнер строки с min-h и flex-wrap', () => {
      create();
      const row = el().firstElementChild!;
      expect(row.classList.contains('flex-wrap')).toBe(true);
      expect(row.classList.contains('min-h-11')).toBe(true);
      expect(row.classList.contains('md:min-h-10')).toBe(true);
    });
  });

  describe('события', () => {
    it('смена выбора отдаёт порядок', () => {
      create();
      choose('title-asc');
      choose('title-desc');
      expect(emitted).toEqual(['title-asc', 'title-desc']);
    });

    it('если страница порядок не приняла, select возвращается к входу order', async () => {
      create({ order: 'newest' });
      choose('title-asc');
      await fixture.whenStable();
      expect(select().value).toBe('newest');
    });

    it('если страница порядок приняла, select показывает новый', async () => {
      create({ order: 'newest' });
      fixture.componentInstance.orderChange.subscribe((o) => set({ order: o }));
      choose('title-asc');
      await fixture.whenStable();
      expect(select().value).toBe('title-asc');
    });

    it('фокус на select переживает смену total, searching и order', () => {
      create();
      select().focus();
      const node = select();
      set({ total: null, searching: true });
      set({ total: 7 });
      set({ order: 'title-asc' });
      expect(select()).toBe(node);
      expect(document.activeElement).toBe(node);
    });
  });
});
