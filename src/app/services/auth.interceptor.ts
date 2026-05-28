// HTTP-интерцептор: добавляет Bearer-токен ко всем запросам, кроме /api/auth/*.
// На 401 — выходим из сессии и шлём в /auth/login.

import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  // Эндпоинты /api/auth/* публичные — токен туда не нужен.
  const isAuthEndpoint = req.url.includes('/api/auth/');
  const token = auth.token();

  const authedReq =
    !isAuthEndpoint && token
      ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
      : req;

  return next(authedReq).pipe(
    catchError((err) => {
      if (err?.status === 401 && !isAuthEndpoint) {
        auth.logout();
        router.navigate(['/auth/login']);
      }
      return throwError(() => err);
    }),
  );
};
