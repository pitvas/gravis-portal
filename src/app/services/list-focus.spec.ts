import { neighborId } from './list-focus';

describe('neighborId', () => {
  it('следующая строка, а у последней — предыдущая', () => {
    expect(neighborId(['a', 'b', 'c'], 'b')).toBe('c');
    expect(neighborId(['a', 'b', 'c'], 'c')).toBe('b');
  });

  it('единственная строка или неизвестный id — нет соседа', () => {
    expect(neighborId(['a'], 'a')).toBeUndefined();
    expect(neighborId(['a', 'b'], 'x')).toBeUndefined();
  });
});
