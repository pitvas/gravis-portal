import { demoDeletedIn, isDemoFull } from './demo';

const MIN = 60_000;
const HOUR = 60 * MIN;
const NOW = Date.parse('2026-12-16T10:00:00Z');
const left = (ms: number) => demoDeletedIn(new Date(NOW + ms).toISOString(), NOW);

describe('demoDeletedIn', () => {
  it.each([
    ['23 ч 59 мин', 23 * HOUR + 59 * MIN, 'Deleted in 23 hours'],
    ['24 ч', 24 * HOUR, 'Deleted in 24 hours'],
    ['ровно 1 ч', HOUR, 'Deleted in 1 hour'],
    ['1 ч 59 мин', HOUR + 59 * MIN, 'Deleted in 1 hour'],
    ['59 мин', 59 * MIN, 'Deleted in 59 minutes'],
    ['40 мин', 40 * MIN, 'Deleted in 40 minutes'],
    ['2 мин 10 с', 2 * MIN + 10_000, 'Deleted in 2 minutes'],
    ['1 мин', MIN, 'Deleted in 1 minute'],
    ['30 с', 30_000, 'Deleted in 1 minute'],
    ['срок уже прошёл', -5000, 'Deleted in 1 minute'],
  ])('%s -> «%s»', (_name, ms, text) => {
    expect(left(ms)).toBe(text);
  });

  it('нечитаемая дата не даёт NaN в тексте', () => {
    expect(demoDeletedIn('oops', NOW)).toBe('Deleted in 1 minute');
  });
});

describe('isDemoFull', () => {
  it('по code из тела ответа', () => {
    expect(isDemoFull({ status: 403, error: { code: 'DEMO_FULL' } })).toBe(true);
    expect(isDemoFull({ status: 403, error: { code: 'OTHER' } })).toBe(false);
    expect(isDemoFull({ status: 500 })).toBe(false);
    expect(isDemoFull(null)).toBe(false);
  });
});
