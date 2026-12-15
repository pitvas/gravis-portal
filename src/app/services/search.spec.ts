import { TestBed } from '@angular/core/testing';
import { SearchService, effectiveQuery, isTooShortQuery } from './search';

describe('SearchService', () => {
  let search: SearchService;

  beforeEach(() => (search = TestBed.inject(SearchService)));

  it('apply обрезает пробелы по краям; одни пробелы — пустой запрос', () => {
    search.apply('  pass  ');
    expect(search.query()).toBe('pass');
    search.apply('   ');
    expect(search.query()).toBe('');
  });

  describe('минимальная длина запроса (code points после trim и NFC)', () => {
    it('один символ — пустой запрос, в том числе эмодзи и составной символ', () => {
      for (const raw of ['a', '  a  ', '👍', 'e\u0301']) {
        search.apply('pass');
        search.apply(raw);
        expect(search.query()).toBe('');
      }
    });

    it('два символа — запрос; эмодзи считаются по code points', () => {
      search.apply(' ab ');
      expect(search.query()).toBe('ab');
      search.apply('👍👍');
      expect(search.query()).toBe('👍👍');
    });

    it('effectiveQuery и isTooShortQuery: пусто и пробелы — не «слишком короткий»', () => {
      expect(effectiveQuery('  fo ')).toBe('fo');
      expect(effectiveQuery('f')).toBe('');
      expect(isTooShortQuery('f')).toBe(true);
      expect(isTooShortQuery(' 👍 ')).toBe(true);
      expect(isTooShortQuery('')).toBe(false);
      expect(isTooShortQuery('   ')).toBe(false);
      expect(isTooShortQuery('fo')).toBe(false);
    });
  });

  it('enter сбрасывает запрос, задаёт область и подпись, увеличивает epoch', () => {
    search.enter('categories');
    expect(search.label()).toBe('Search categories');
    search.apply('pass');
    const epoch = search.epoch();

    search.enter('cards');

    expect(search.query()).toBe('');
    expect(search.scope()).toBe('cards');
    expect(search.label()).toBe('Search cards');
    expect(search.epoch()).toBe(epoch + 1);
  });

  it('enter той же области (смена :id) тоже сбрасывает запрос', () => {
    search.enter('cards');
    search.apply('xx');
    search.enter('cards');
    expect(search.query()).toBe('');
  });

  it('clear обнуляет запрос', () => {
    search.apply('xx');
    search.clear();
    expect(search.query()).toBe('');
  });
});
