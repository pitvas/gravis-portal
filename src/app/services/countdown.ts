import { DestroyRef, Signal, computed, effect, inject, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';

// Отсчёт до метки времени (мс с эпохи), а не счётчик «минус секунда»: фоновая вкладка
// замедляет таймеры, а метка остаётся верной. Время читается из Date.now() при каждом
// пересчёте, сигнал `tick` лишь будит computed. Таймер живёт, только пока отсчёт идёт,
// ставится на ближайшую смену отображаемой секунды и снимается вместе с компонентом:
// вечного setInterval нет, приложение не держится нестабильным.
// Вызывать в контексте внедрения.
export function createCountdown(until: Signal<number>): Signal<number> {
  const doc = inject(DOCUMENT);
  const tick = signal(0);
  const remaining = computed(() => {
    tick();
    return Math.max(0, Math.ceil((until() - Date.now()) / 1000));
  });

  effect((onCleanup) => {
    tick();
    const left = until() - Date.now();
    if (left <= 0) return;
    // Через сколько мс изменится ceil(left / 1000). Сработал на миллисекунду раньше —
    // следующий пересчёт поставит короткий таймер на остаток, зависания нет.
    const id = setTimeout(() => tick.update((n) => n + 1), left % 1000 || 1000);
    onCleanup(() => clearTimeout(id));
  });

  // Вернулись на вкладку, пока таймеры спали, — не ждём следующего тика.
  const onVisible = () => {
    if (doc.visibilityState === 'visible') tick.update((n) => n + 1);
  };
  doc.addEventListener('visibilitychange', onVisible);
  inject(DestroyRef).onDestroy(() => doc.removeEventListener('visibilitychange', onVisible));

  return remaining;
}

// 0:42, 1:00 — формат m:ss.
export function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
