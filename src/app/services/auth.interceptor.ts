// HTTP-интерцептор: добавляет Bearer-токен ко всем запросам, кроме /api/auth/*.
// На 401 от защищённого эндпоинта — пробует /refresh, повторяет исходный запрос.
// Если refresh не удался — logout + редирект на /auth/login. Ошибка самого
// повторного запроса (500, 404, повторный 401 …) разлогинивать не должна:
// токен уже обновлён, ошибка уходит вызывающему как есть, без второго refresh.
// Защита от гонки: параллельные 401 используют один общий refresh-запрос.

import { HttpClient, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { Subject, catchError, switchMap, take, tap, throwError } from 'rxjs';
import { AuthService, AuthResponse } from './auth';
import { environment } from '../../environments/environment';

const API_URL = `${environment.apiBaseUrl}/api/auth`;

// Результат общего refresh: либо новый токен, либо ошибка. Ошибку обязательно
// доставляем ожидающим явным значением — молчаливый пропуск оставил бы их
// подписки висеть без next/error/complete.
type RefreshResult = { token: string } | { error: unknown };

// Глобальный лок: пока идёт refresh — все 401 ждут его результата.
let isRefreshing = false;
const refreshResult$ = new Subject<RefreshResult>();

function addBearer(req: HttpRequest<unknown>, token: string) {
  return req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const http = inject(HttpClient);

  const isAuthEndpoint = req.url.includes('/api/auth/');
  const token = auth.token();

  const authedReq = !isAuthEndpoint && token ? addBearer(req, token) : req;

  return next(authedReq).pipe(
    catchError((err) => {
      if (err?.status !== 401 || isAuthEndpoint) {
        return throwError(() => err);
      }

      // 401 на защищённом эндпоинте — пробуем refresh.
      if (!isRefreshing) {
        isRefreshing = true;

        return http.post<AuthResponse>(`${API_URL}/refresh`, {}, { withCredentials: true }).pipe(
          tap((res) => {
            isRefreshing = false;
            auth.setAccessToken(res.token, res.user);
            refreshResult$.next({ token: res.token });
          }),
          // catchError стоит ДО switchMap с повтором: он видит только ошибки самого
          // /refresh. Иначе любая ошибка повтора выглядела бы как провал refresh
          // и выкидывала бы пользователя на логин при свежем токене.
          catchError((refreshErr) => {
            isRefreshing = false;
            refreshResult$.next({ error: refreshErr });
            auth.clearSession();
            router.navigate(['/auth/login']);
            return throwError(() => refreshErr);
          }),
          // Повтор идёт через next (ниже по цепочке), а не через этот интерцептор,
          // поэтому повторный 401 не запускает новый refresh — просто уходит вызывающему.
          switchMap((res) => next(addBearer(req, res.token))),
        );
      }

      // Уже идёт refresh — ждём его результата, затем повторяем либо падаем.
      return refreshResult$.pipe(
        take(1),
        switchMap((result) =>
          'token' in result ? next(addBearer(req, result.token)) : throwError(() => result.error),
        ),
      );
    }),
  );
};
