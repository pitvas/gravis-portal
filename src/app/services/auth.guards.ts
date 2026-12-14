// Functional route guards.
// authGuard:         защищает приложение — без токена кидает на /auth/login.
// publicGuard:       защищает /auth/* — авторизованных не пускает обратно на login/register.
// pendingEmailGuard: защищает шаги verify/details — без e-mail с первого шага
//                    возвращает в начало регистрации.

import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth';

export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.isAuthenticated()) return true;
  return router.createUrlTree(['/auth/login']);
};

export const publicGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isAuthenticated()) return true;
  return router.createUrlTree(['/category']);
};

// Шаги verify/details имеют смысл только после ввода e-mail на первом шаге.
// Проверка живёт в guard, а не в конструкторе компонента: navigate() из
// конструктора routed-компонента отменяет уже идущую навигацию и даёт
// мигание «чужой» страницей перед редиректом.
export const pendingEmailGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.pendingEmail()) return true;
  return router.createUrlTree(['/auth/register/email']);
};
