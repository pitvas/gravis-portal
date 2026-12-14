import { vi } from 'vitest';

// В окружении unit-test (Node 26 + jsdom) глобальный localStorage оказывается
// undefined, поэтому тесты, трогающие хранилище, подменяют его in-memory
// реализацией. Подмену снимает vi.unstubAllGlobals() (делается в helper-е).

export class MemoryStorage implements Storage {
  private readonly map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
  // Для проверок вида «в хранилище нет секрета».
  dump(): Record<string, string> {
    return Object.fromEntries(this.map);
  }
}

export function stubWebStorage(): void {
  vi.stubGlobal('localStorage', new MemoryStorage());
  vi.stubGlobal('sessionStorage', new MemoryStorage());
}
