// Общий для вкладок замок (Web Locks) на запросы, которые меняют refresh-cookie: /refresh и
// смена пароля. Ответ каждого из них кладёт в браузер новую cookie, поэтому два таких запроса
// из разных вкладок не должны пересекаться: поздний ответ перезаписал бы свежую cookie уже
// отозванной. Файл без зависимостей от AuthService: его импортируют и сервис, и interceptor.

import { HttpContextToken, HttpInterceptorFn } from '@angular/common/http';
// eslint-disable-next-line no-restricted-syntax -- замок вкладок построен на Promise; отписка не должна обрывать запрос под замком
import { defer, from, lastValueFrom, timeout } from 'rxjs';

// Имя замка — одно на все места.
export const AUTH_LOCK_NAME = 'gravis.auth.refresh';

// Потолок на ответ запроса под замком (отсчёт с момента, когда замок взят). Смена пароля
// хеширует argon2id на сервере, поэтому запас больше, чем у /refresh; но зависший ответ
// всё равно не должен держать замок других вкладок: по таймауту запрос отменяется.
export const LOCKED_REQUEST_TIMEOUT_MS = 20_000;

// Метка запроса: «выполнить сам сетевой вызов под замком вкладок».
export const UNDER_AUTH_LOCK = new HttpContextToken<boolean>(() => false);

// Без Web Locks (старый браузер, окружение без navigator.locks) задача идёт сразу, без замка.
export function runUnderAuthLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  return locks ? locks.request(AUTH_LOCK_NAME, task) : task();
}

// Регистрируется ПОСЛЕ authInterceptor, то есть стоит ближе к сети. Так замок оборачивает
// только сам запрос: на 401 он уже отпущен, когда authInterceptor зовёт AuthService.refresh()
// (тот ждёт тот же замок), и повтор через `next` берёт замок заново. Замок снаружи
// authInterceptor дал бы взаимную блокировку: refresh ждёт замок, который держит его же 401.
// Запрос живёт сам по себе: отписка подписчика его не отменяет (сервер мог уже сменить cookie,
// а потерянный ответ оставил бы вкладку со старой).
export const authLockInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.context.get(UNDER_AUTH_LOCK)) return next(req);
  return defer(() =>
    from(runUnderAuthLock(() => lastValueFrom(next(req).pipe(timeout(LOCKED_REQUEST_TIMEOUT_MS))))),
  );
};
