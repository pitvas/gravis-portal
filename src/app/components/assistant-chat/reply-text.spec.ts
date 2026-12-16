import { parseReplyText } from './reply-text';

describe('parseReplyText', () => {
  it('один абзац', () => {
    expect(parseReplyText('Hello there')).toEqual([{ kind: 'paragraph', text: 'Hello there' }]);
  });

  it('абзацы разделены пустой строкой, перенос внутри абзаца сохраняется', () => {
    expect(parseReplyText('First line\nsecond line\n\nNext paragraph')).toEqual([
      { kind: 'paragraph', text: 'First line\nsecond line' },
      { kind: 'paragraph', text: 'Next paragraph' },
    ]);
  });

  it('несколько пустых строк подряд и пробелы на «пустой» строке — один разрыв', () => {
    expect(parseReplyText('a\n\n\n\nb\n  \nc')).toEqual([
      { kind: 'paragraph', text: 'a' },
      { kind: 'paragraph', text: 'b' },
      { kind: 'paragraph', text: 'c' },
    ]);
  });

  it('подряд идущие «1. …» — нумерованный список', () => {
    expect(parseReplyText('1. Open a category\n2. Press Play\n3. Flip cards')).toEqual([
      { kind: 'list', start: 1, items: ['Open a category', 'Press Play', 'Flip cards'] },
    ]);
  });

  it('список начинается с первого номера, а разорванный пустой строкой продолжает счёт', () => {
    expect(parseReplyText('3. third\n4. fourth\n\n5. fifth')).toEqual([
      { kind: 'list', start: 3, items: ['third', 'fourth'] },
      { kind: 'list', start: 5, items: ['fifth'] },
    ]);
  });

  it('вступление и список в одном абзаце разделяются на блоки', () => {
    expect(parseReplyText('Steps:\n1. one\n2. two\nThat is all.')).toEqual([
      { kind: 'paragraph', text: 'Steps:' },
      { kind: 'list', start: 1, items: ['one', 'two'] },
      { kind: 'paragraph', text: 'That is all.' },
    ]);
  });

  it('«1)», «1.» без текста и число в середине строки — не список', () => {
    expect(parseReplyText('1) not a list\n2.\nabout 3. things')).toEqual([
      { kind: 'paragraph', text: '1) not a list\n2.\nabout 3. things' },
    ]);
  });

  it('markdown и разметка остаются как есть', () => {
    const text = '**bold** `code` # heading\n- item\n<b>x</b> <script>alert(1)</script>';
    expect(parseReplyText(text)).toEqual([{ kind: 'paragraph', text }]);
  });

  it('CRLF приводится к LF; пустой текст — нет блоков', () => {
    expect(parseReplyText('a\r\n\r\nb')).toEqual([
      { kind: 'paragraph', text: 'a' },
      { kind: 'paragraph', text: 'b' },
    ]);
    expect(parseReplyText('')).toEqual([]);
    expect(parseReplyText('  \n\n ')).toEqual([]);
  });

  it('абзац после списка с отступом остаётся абзацем', () => {
    expect(parseReplyText('1. a\n2. b\n\nAfter the list')).toEqual([
      { kind: 'list', start: 1, items: ['a', 'b'] },
      { kind: 'paragraph', text: 'After the list' },
    ]);
  });
});
