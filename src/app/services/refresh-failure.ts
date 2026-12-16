// Что делать, когда обновить сессию не удалось: общее для HTTP-interceptor-а и для запросов
// помощника (hashbrown ходит через fetch, мимо HttpClient). Один код на оба места, чтобы
// поведение при потере сессии не разошлось.

import { Router } from '@angular/router';
import { AuthService } from './auth';

// Ошибка общего refresh приходит к каждому ждавшему как один и тот же объект.
// Очистку сессии и переход на логин делаем один раз на ошибку, а не по разу на запрос.
const handledRefreshErrors = new WeakSet<object>();

export function handleRefreshFailure(auth: AuthService, router: Router, refreshErr: unknown): void {
  const isObject = typeof refreshErr === 'object' && refreshErr !== null;
  if (isObject && handledRefreshErrors.has(refreshErr)) return;
  if (isObject) handledRefreshErrors.add(refreshErr);
  // Демо ли это, узнаём до очистки сессии: после неё профиля уже нет.
  const wasDemo = auth.isDemo();
  auth.clearSession();
  // Сообщение показывает страница логина: snackbar (Material) не должен попадать
  // в initial-чанк, куда входит этот код. Только на 401: таймаут и сбой сети
  // — не «сессия истекла», а временная проблема.
  const expired = isObject && (refreshErr as { status?: number }).status === 401;
  auth.sessionExpired.set(expired);
  auth.demoEnded.set(expired && wasDemo);
  router.navigate(['/auth/login']);
}
