import { stubWebStorage } from '../testing/memory-storage';
import { CARDS_SORT_KEY, CATEGORIES_SORT_KEY, ListSort } from './list-sort';

describe('ListSort', () => {
  beforeEach(() => stubWebStorage());
  afterEach(() => vi.unstubAllGlobals());

  it('по умолчанию newest', () => {
    expect(new ListSort(CARDS_SORT_KEY).order()).toBe('newest');
  });

  it('set меняет порядок и пишет его в хранилище под своим ключом', () => {
    const sort = new ListSort(CATEGORIES_SORT_KEY);
    sort.set('title-asc');
    expect(sort.order()).toBe('title-asc');
    expect(localStorage.getItem('gravis.sort.categories')).toBe('title-asc');
    expect(localStorage.getItem('gravis.sort.cards')).toBeNull();
  });

  it('порядок переживает перезагрузку (новый экземпляр читает хранилище)', () => {
    new ListSort(CARDS_SORT_KEY).set('title-desc');
    expect(new ListSort(CARDS_SORT_KEY).order()).toBe('title-desc');
  });

  it('у категорий и карточек порядок свой', () => {
    new ListSort(CATEGORIES_SORT_KEY).set('title-asc');
    expect(new ListSort(CARDS_SORT_KEY).order()).toBe('newest');
  });

  it.each(['', 'oldest', '"newest"', '{}', 'null', 'TITLE-ASC'])(
    'мусор %j в хранилище — newest',
    (garbage) => {
      localStorage.setItem(CARDS_SORT_KEY, garbage);
      expect(new ListSort(CARDS_SORT_KEY).order()).toBe('newest');
    },
  );

  it('хранилище бросает при чтении и записи: newest, выбор живёт в памяти', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    vi.stubGlobal('localStorage', broken);
    const sort = new ListSort(CARDS_SORT_KEY);
    expect(sort.order()).toBe('newest');
    expect(() => sort.set('title-asc')).not.toThrow();
    expect(sort.order()).toBe('title-asc');
  });

  it('хранилища нет вовсе: newest без ошибки', () => {
    vi.stubGlobal('localStorage', undefined);
    const sort = new ListSort(CARDS_SORT_KEY);
    expect(sort.order()).toBe('newest');
    expect(() => sort.set('title-desc')).not.toThrow();
    expect(sort.order()).toBe('title-desc');
  });
});
