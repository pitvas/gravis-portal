// Разбор текста ответа помощника на блоки для шаблона. Ответ — обычный текст, не markdown:
// разметка не поддерживается, а всё, что похоже на неё, остаётся как написано (в шаблоне оно
// выводится интерполяцией и разметкой стать не может). Правила — docs/specs/assistant.md.

export type ReplyBlock =
  { kind: 'paragraph'; text: string } | { kind: 'list'; start: number; items: string[] };

const ITEM = /^(\d{1,9})\.\s+(\S.*)$/;

// Абзацы разделены пустой строкой; перенос строки внутри абзаца сохраняется. Подряд идущие
// строки вида «3. …» складываются в нумерованный список, начинающийся с первого номера:
// список, разорванный пустой строкой, остаётся двумя списками, и второй продолжает счёт.
export function parseReplyText(text: string): ReplyBlock[] {
  const blocks: ReplyBlock[] = [];
  for (const chunk of text.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/)) {
    let prose: string[] = [];
    let list: { start: number; items: string[] } | null = null;
    const flush = () => {
      if (prose.length) blocks.push({ kind: 'paragraph', text: prose.join('\n') });
      if (list) blocks.push({ kind: 'list', ...list });
      prose = [];
      list = null;
    };
    for (const line of chunk.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const item = ITEM.exec(trimmed);
      if (item) {
        if (prose.length) flush();
        list ??= { start: Number(item[1]), items: [] };
        list.items.push(item[2]);
      } else {
        if (list) flush();
        prose.push(trimmed);
      }
    }
    flush();
  }
  return blocks;
}
