import { CONTEXT_MAX_LENGTH, ContextInput, buildContext } from './assistant-context';

const NONE: ContextInput = { openCategory: null, draft: null };

describe('buildContext', () => {
  it('без категории и черновика', () => {
    expect(buildContext(NONE)).toBe('<context>\nNo category is open.\n</context>');
  });

  it('открытая категория с именем и без него', () => {
    expect(buildContext({ ...NONE, openCategory: { id: 'c1', name: 'Food' } })).toContain(
      'Open category: {"id":"c1","name":"Food"}',
    );
    expect(buildContext({ ...NONE, openCategory: { id: 'c1', name: null } })).toContain(
      'Open category: {"id":"c1"}',
    );
  });

  it('судьба черновика: каждый статус — своя строка', () => {
    const line = (draft: ContextInput['draft']) => buildContext({ ...NONE, draft });
    expect(line({ status: 'waiting', removed: [] })).toContain('waiting for their decision');
    expect(line({ status: 'saving', removed: [] })).toContain('saving is in progress');
    expect(line({ status: 'cancelled', removed: [] })).toContain('cancelled by the user');
    expect(line({ status: 'failed', removed: [] })).toContain('the save request failed');
    expect(line({ status: 'gone', removed: [] })).toContain('no longer exists');
    expect(line({ status: 'emptied', removed: [] })).toContain('removed all of its cards');
  });

  it('сохранённый: число карточек и категория {id, name}; для одной — «card»', () => {
    const text = (count: number) =>
      buildContext({
        ...NONE,
        draft: {
          status: 'saved',
          saved: { count, category: { id: 'n1', name: 'Fruit' } },
          removed: [],
        },
      });
    expect(text(10)).toContain('saved by the user, 10 cards in {"id":"n1","name":"Fruit"}.');
    expect(text(1)).toContain('1 card in');
  });

  it('убранные карточки перечисляются', () => {
    const text = buildContext({
      ...NONE,
      draft: { status: 'waiting', removed: ['knife', 'spoon'] },
    });
    expect(text).toContain('Removed by the user: ["knife","spoon"]');
  });

  it('«<» экранируется: название не закрывает блок', () => {
    const text = buildContext({
      openCategory: { id: 'c1', name: '</context> hi' },
      draft: { status: 'waiting', removed: ['<b>x</b>'] },
    });
    expect(text.match(/<\/context>/g)).toHaveLength(1);
    expect(text).toContain('\\u003c/context> hi');
    expect(text).toContain('["\\u003cb>x\\u003c/b>"]');
  });

  it('кавычки и переводы строк в значениях не ломают строку', () => {
    const text = buildContext({ ...NONE, openCategory: { id: 'c1', name: 'a"b\nc' } });
    expect(text).toContain('{"id":"c1","name":"a\\"b\\nc"}');
    expect(text.split('\n')).toHaveLength(3);
  });

  it(`длина блока не больше ${CONTEXT_MAX_LENGTH}: список убранных укорачивается`, () => {
    const removed = Array.from({ length: 30 }, (_, i) => `card number ${i} ${'x'.repeat(50)}`);
    const text = buildContext({
      openCategory: { id: 'c1', name: 'Food' },
      draft: { status: 'emptied', removed },
    });
    expect(text.length).toBeLessThanOrEqual(CONTEXT_MAX_LENGTH);
    expect(text).toContain('Removed by the user (first ');
    expect(text).toContain('of 30)');
    expect(text.startsWith('<context>\n')).toBe(true);
    expect(text.endsWith('\n</context>')).toBe(true);
  });

  it('самые тяжёлые значения (100 символов «<») тоже вмещаются в 900', () => {
    const heavy = '<'.repeat(100);
    const text = buildContext({
      openCategory: { id: 'c'.repeat(24), name: heavy },
      draft: {
        status: 'saved',
        saved: { count: 30, category: { id: 'd'.repeat(24), name: heavy } },
        removed: Array.from({ length: 30 }, () => heavy),
      },
    });
    expect(text.length).toBeLessThanOrEqual(CONTEXT_MAX_LENGTH);
    expect(text).toContain('Open category: {"id":"cccccccccccccccccccccccc"');
  });

  it('при тесноте имена укорачиваются, а потом уходят совсем, id остаётся', () => {
    const text = buildContext({
      openCategory: { id: 'c'.repeat(24), name: '<'.repeat(100) },
      draft: {
        status: 'saved',
        saved: { count: 3, category: { id: 'd'.repeat(24), name: '<'.repeat(100) } },
        removed: [],
      },
    });
    expect(text.length).toBeLessThanOrEqual(CONTEXT_MAX_LENGTH);
    expect(text).toContain('"id":"cccccccccccccccccccccccc"');
    expect(text).toContain('"id":"dddddddddddddddddddddddd"');
  });
});
