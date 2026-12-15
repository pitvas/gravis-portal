// Копия записи без ключа: сторы хранят списки как Record по id, а сигналу нужен новый объект.
export function omit<T>(record: Record<string, T>, id: string): Record<string, T> {
  const next = { ...record };
  delete next[id];
  return next;
}
