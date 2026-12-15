// HTTP-интерцептор: добавляет Bearer-токен ко всем запросам, кроме /api/auth/*.
// На 401 от защищённого эндпоинта — пробует /refresh, повторяет исходный запрос.
// Если refresh не удался — logout + редирект на /auth/login (при 401 от /refresh страница
// логина покажет «сессия истекла»; сетевой сбой — без сообщения). Ошибка самого
// повторного запроса (500, 404, повторный 401 …) разлогинивать не должна:
// токен уже обновлён, ошибка уходит вызывающему как есть, без второго refresh.
// Параллельные 401 не координируются здесь: AuthService.refresh() отдаёт им один
// общий запрос (и держит замок вкладок), а каждый затем повторяет свой запрос.

import { HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth';

// Ошибка общего refresh приходит к каждому ждавшему как один и тот же объект.
// Очистку сессии и переход на логин делаем один раз на ошибку, а не по разу на запрос.
const handledRefreshErrors = new WeakSet<object>();

function addBearer(req: HttpRequest<unknown>, token: string) {
  return req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  const isAuthEndpoint = req.url.includes('/api/auth/');
  const token = auth.token();

  const authedReq = !isAuthEndpoint && token ? addBearer(req, token) : req;

  return next(authedReq).pipe(
    catchError((err) => {
      if (err?.status !== 401 || isAuthEndpoint) {
        return throwError(() => err);
      }

      // Пока запрос был в пути, токен уже обновили (другой запрос или init):
      // второй refresh не нужен — повторяем с текущим токеном.
      const current = auth.token();
      if (current && current !== token) {
        return next(addBearer(req, current));
      }

      return auth.refresh().pipe(
        // catchError стоит ДО switchMap с повтором: он видит только ошибки самого
        // /refresh. Иначе любая ошибка повтора выглядела бы как провал refresh
        // и выкидывала бы пользователя на логин при свежем токене.
        catchError((refreshErr) => {
          const isObject = typeof refreshErr === 'object' && refreshErr !== null;
          if (!isObject || !handledRefreshErrors.has(refreshErr)) {
            if (isObject) handledRefreshErrors.add(refreshErr);
            auth.clearSession();
            // Сообщение показывает страница логина: snackbar (Material) не должен попадать
            // в initial-чанк, куда входит этот interceptor. Только на 401: таймаут и сбой сети
            // — не «сессия истекла», а временная проблема.
            auth.sessionExpired.set(isObject && refreshErr.status === 401);
            router.navigate(['/auth/login']);
          }
          return throwError(() => refreshErr);
        }),
        // Повтор идёт через next (ниже по цепочке), а не через этот интерцептор,
        // поэтому повторный 401 не запускает новый refresh — просто уходит вызывающему.
        switchMap((res) => next(addBearer(req, res.token))),
      );
    }),
  );
};
