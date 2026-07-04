// HTTP-интерцептор: добавляет Bearer-токен ко всем запросам, кроме /api/auth/*.
// На 401 от защищённого эндпоинта — пробует /refresh, повторяет исходный запрос.
// Если refresh не удался — logout + редирект на /auth/login.
// Защита от гонки: параллельные 401 используют один общий refresh-запрос.

import { HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { BehaviorSubject, catchError, filter, switchMap, take, throwError } from 'rxjs';
import { AuthService, AuthResponse } from './auth';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';

const API_URL = `${environment.apiBaseUrl}/api/auth`;

// Глобальный лок: пока идёт refresh — все 401 ждут его результата.
let isRefreshing = false;
const refreshDone$ = new BehaviorSubject<string | null>(null);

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
        refreshDone$.next(null);

        return http
          .post<AuthResponse>(`${API_URL}/refresh`, {}, { withCredentials: true })
          .pipe(
            switchMap((res) => {
              isRefreshing = false;
              auth.setAccessToken(res.token, res.user);
              refreshDone$.next(res.token);
              return next(addBearer(req, res.token));
            }),
            catchError((refreshErr) => {
              isRefreshing = false;
              refreshDone$.next(null);
              auth.clearSession();
              router.navigate(['/auth/login']);
              return throwError(() => refreshErr);
            }),
          );
      }

      // Уже идёт refresh — ждём его завершения, затем повторяем.
      return refreshDone$.pipe(
        filter((t) => t !== null),
        take(1),
        switchMap((newToken) => next(addBearer(req, newToken!))),
      );
    }),
  );
};
