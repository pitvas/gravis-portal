import type { LoadStatus } from './load-status';

describe('LoadStatus', () => {
  // Тип существует только на этапе компиляции, поэтому проверяем контракт:
  // каждое из четырёх состояний присваиваемо и различимо в рантайме.
  it('покрывает четыре состояния списка', () => {
    const all: LoadStatus[] = ['idle', 'loading', 'loaded', 'error'];
    expect(new Set(all).size).toBe(4);
  });

  it('не принимает посторонние значения (проверка на уровне типов)', () => {
    // @ts-expect-error — 'done' не входит в LoadStatus
    const invalid: LoadStatus = 'done';
    expect(invalid).toBe('done');
  });
});
