import { vi } from 'vitest';

// Минимальная, но честная модель navigator.locks: замок эксклюзивный, запросы встают в
// очередь, следующий колбэк стартует только когда промис предыдущего завершился. Заглушка,
// которая сразу вызывает колбэк, не поймала бы взаимную блокировку.
export function fakeLocks() {
  let tail: Promise<unknown> = Promise.resolve();
  let held = false;
  const names: string[] = [];
  const request = vi.fn((name: string, cb: () => Promise<unknown>) => {
    names.push(name);
    return new Promise((resolve, reject) => {
      tail = tail.then(async () => {
        held = true;
        try {
          resolve(await cb());
        } catch (e) {
          reject(e);
        } finally {
          held = false;
        }
      });
    });
  });
  return { request, names, isHeld: () => held };
}
