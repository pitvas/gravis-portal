// Functional route guards.
// authGuard:         защищает приложение — без токена кидает на /auth/login.
// publicGuard:       защищает /auth/* — авторизованных не пускает обратно на login/register.
// pendingEmailGuard: защищает шаг verify — без e-mail с первого шага
//                    возвращает в начало регистрации.
// emailVerifiedGuard: защищает шаг details — без подтверждённого e-mail
//                    возвращает на verify (или на шаг email, если e-mail не введён).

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

// Шаг verify имеет смысл только после ввода e-mail на первом шаге.
// Проверка живёт в guard, а не в конструкторе компонента: navigate() из
// конструктора routed-компонента отменяет уже идущую навигацию и даёт
// мигание «чужой» страницей перед редиректом.
export const pendingEmailGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.pendingEmail()) return true;
  return router.createUrlTree(['/auth/register/email']);
};

// Шаг details доступен только после успешного verify-code. Смотрим на emailVerified,
// а не на токен: старый API токен не выдаёт (совместимость на время выкладки), а
// наличие и валидность токена проверяет сам API. Состояние в памяти, поэтому после
// перезагрузки на details оно пусто — отправляем назад, а не показываем форму.
export const emailVerifiedGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.emailVerified() && auth.pendingEmail()) return true;
  return router.createUrlTree([
    auth.pendingEmail() ? '/auth/register/verify' : '/auth/register/email',
  ]);
};
