import { AssistantDraft } from './assistant-model';
import { clampMessage, createLabel, draftTitle, retryAfterText, savedText } from './assistant-text';

describe('assistant-text', () => {
  describe('retryAfterText', () => {
    it.each([
      [null, 'Try again tomorrow.'],
      [NaN, 'Try again tomorrow.'],
      [0, 'Try again in 1 min.'],
      [1, 'Try again in 1 min.'],
      [60, 'Try again in 1 min.'],
      [61, 'Try again in 2 min.'],
      [90, 'Try again in 2 min.'],
      [3600, 'Try again in 60 min.'],
      [3601, 'Try again in 2 h.'],
      [7200, 'Try again in 2 h.'],
      [18000, 'Try again in 5 h.'],
      [18001, 'Try again in 6 h.'],
    ])('%s с → «%s»', (seconds, expected) => {
      expect(retryAfterText(seconds)).toBe(expected);
    });
  });

  describe('draftTitle', () => {
    const cards = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ title: `t${i}`, definition: 'd' }));

    it('существующая и новая категория, 1 карточка, пусто', () => {
      const existing = new AssistantDraft(
        1,
        { kind: 'existing', categoryId: 'c', categoryName: 'Kitchen' },
        cards(10),
      );
      expect(draftTitle(existing)).toBe('10 cards for "Kitchen"');
      const created = new AssistantDraft(2, { kind: 'new', categoryName: 'Kitchen' }, cards(1));
      expect(draftTitle(created)).toBe('1 card for new category "Kitchen"');
      created.cards.set([]);
      expect(draftTitle(created)).toBe('No cards left');
    });
  });

  it('savedText и createLabel: единственное число для одной карточки', () => {
    expect(savedText(10, 'Kitchen')).toBe('10 cards added to Kitchen');
    expect(savedText(1, 'Kitchen')).toBe('1 card added to Kitchen');
    expect(createLabel(1)).toBe('Create 1 card');
    expect(createLabel(12)).toBe('Create 12 cards');
  });

  describe('clampMessage', () => {
    it('короткий текст не трогает', () => {
      expect(clampMessage('abc', 5)).toBe('abc');
    });
    it('режет до max', () => {
      expect(clampMessage('abcdef', 5)).toBe('abcde');
    });
    it('не оставляет половину суррогатной пары', () => {
      const text = 'aaaa😀';
      expect(clampMessage(text, 5)).toBe('aaaa');
      expect(clampMessage(text, 6)).toBe(text);
    });
  });
});
