// После удаления строки фокус остаётся на уничтоженной кнопке, то есть уходит в body
// (WCAG 2.4.3). Переносим его на соседа: следующая строка, а если удалена последняя —
// предыдущая. Id соседа берём до удаления, пока строки ещё в DOM.
export function neighborId(ids: readonly string[], removedId: string): string | undefined {
  const index = ids.indexOf(removedId);
  if (index === -1) return undefined;
  return ids[index + 1] ?? ids[index - 1];
}
