import { TestBed } from '@angular/core/testing';
import { SearchService } from './search';

describe('SearchService', () => {
  let search: SearchService;

  beforeEach(() => (search = TestBed.inject(SearchService)));

  it('apply обрезает пробелы по краям; одни пробелы — пустой запрос', () => {
    search.apply('  pass  ');
    expect(search.query()).toBe('pass');
    search.apply('   ');
    expect(search.query()).toBe('');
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
    search.apply('x');
    search.enter('cards');
    expect(search.query()).toBe('');
  });

  it('clear обнуляет запрос', () => {
    search.apply('x');
    search.clear();
    expect(search.query()).toBe('');
  });
});
