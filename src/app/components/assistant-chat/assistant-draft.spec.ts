import { DRAFT_LIMITS, clip, normalizeCards, normalizeCategoryName } from './assistant-draft';

const card = (title: unknown, definition: unknown, notes?: unknown) => ({
  title,
  definition,
  notes,
});

describe('normalizeCards', () => {
  it('обрезает пробелы у названия, определения и заметок', () => {
    expect(normalizeCards([card('  knife ', ' a blade\n', '  sharp ')])).toEqual([
      { title: 'knife', definition: 'a blade', notes: 'sharp' },
    ]);
  });

  it('пустые заметки опускает', () => {
    expect(normalizeCards([card('a', 'b', '   ')])).toEqual([{ title: 'a', definition: 'b' }]);
    expect(normalizeCards([{ title: 'a', definition: 'b' }])).toEqual([
      { title: 'a', definition: 'b' },
    ]);
  });

  it('выбрасывает карточки без названия или определения', () => {
    expect(
      normalizeCards([card('', 'x'), card('x', ''), card('  ', ' '), card('ok', 'fine')]),
    ).toEqual([{ title: 'ok', definition: 'fine' }]);
  });

  it('выбрасывает карточку с названием длиннее 100, а 100 оставляет', () => {
    const cards = normalizeCards([card('t'.repeat(101), 'd'), card('t'.repeat(100), 'd')]);
    expect(cards.map((c) => c.title.length)).toEqual([100]);
  });

  it('обрезает определение и заметки до 500, не разрезая суррогатную пару', () => {
    const [long] = normalizeCards([card('a', 'd'.repeat(600), 'n'.repeat(600))]);
    expect(long.definition.length).toBe(500);
    expect(long.notes!.length).toBe(500);

    const emoji = '😀';
    const [cut] = normalizeCards([card('a', 'x'.repeat(499) + emoji)]);
    expect(cut.definition).toBe('x'.repeat(499));
  });

  it('выбрасывает повторы названия без учёта регистра, первая остаётся', () => {
    expect(
      normalizeCards([
        card('Knife', 'one'),
        card('knife', 'two'),
        card('KNIFE', 'three'),
        card('fork', 'f'),
      ]),
    ).toEqual([
      { title: 'Knife', definition: 'one' },
      { title: 'fork', definition: 'f' },
    ]);
  });

  it(`оставляет не больше ${DRAFT_LIMITS.cards}`, () => {
    const many = Array.from({ length: 50 }, (_, i) => card(`w${i}`, 'd'));
    const result = normalizeCards(many);
    expect(result.length).toBe(30);
    expect(result[29].title).toBe('w29');
  });

  it('повторы и мусор не занимают места из 30', () => {
    const items = [
      ...Array.from({ length: 10 }, () => card('same', 'd')),
      ...Array.from({ length: 35 }, (_, i) => card(`w${i}`, 'd')),
    ];
    expect(normalizeCards(items).length).toBe(30);
  });

  it('не массив и не объекты — пустой результат, а не исключение', () => {
    expect(normalizeCards(undefined)).toEqual([]);
    expect(normalizeCards('cards')).toEqual([]);
    expect(normalizeCards([null, 5, 'x', [], card(1, 2)])).toEqual([]);
  });
});

describe('normalizeCategoryName', () => {
  it('обрезает пробелы и длину до 100', () => {
    expect(normalizeCategoryName('  Kitchen ')).toBe('Kitchen');
    expect(normalizeCategoryName('N'.repeat(150))).toBe('N'.repeat(100));
  });

  it('не строка — пустое имя', () => {
    expect(normalizeCategoryName(undefined)).toBe('');
    expect(normalizeCategoryName(42)).toBe('');
  });
});

describe('clip', () => {
  it('короткое не трогает, длинное режет по длине', () => {
    expect(clip('abc', 5)).toBe('abc');
    expect(clip('abcdef', 3)).toBe('abc');
  });

  it('убирает пробел на месте разреза', () => {
    expect(clip('ab cd', 3)).toBe('ab');
  });
});
