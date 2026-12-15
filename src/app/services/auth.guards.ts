// Functional route guards.
// authGuard:         защищает приложение — без токена кидает на /auth/login.
// publicGuard:       защищает /auth/* — авторизованных не пускает обратно на login/register.
// pendingEmailGuard: защищает шаг verify — без e-mail, на который ушёл код, возвращает
//                    на шаг email. Флоу берётся из data маршрута (`data: { flow }`).
// verifiedGuard:     защищает шаг после verify (details регистрации, новый пароль сброса):
//                    без токена подтверждения возвращает назад.

import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth';
import { AuthFlowService, FLOWS, Flow } from './auth-flow';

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

// Маршруты флоу обязаны объявить data.flow: молчаливый запасной вариант отправил бы
// пользователя сброса в регистрацию.
function flowOf(route: ActivatedRouteSnapshot): Flow {
  const flow = route.data['flow'];
  if (flow !== 'register' && flow !== 'reset') {
    throw new Error('Route is missing data.flow');
  }
  return flow;
}

// Шаг verify имеет смысл только после ввода e-mail на первом шаге.
// Проверка живёт в guard, а не в конструкторе компонента: navigate() из
// конструктора routed-компонента отменяет уже идущую навигацию и даёт
// мигание «чужой» страницей перед редиректом.
export const pendingEmailGuard: CanActivateFn = (route) => {
  const flow = flowOf(route);
  const flows = inject(AuthFlowService);
  const router = inject(Router);
  if (flows.state(flow).email()) return true;
  return router.createUrlTree([FLOWS[flow].email]);
};

// Состояние в памяти, поэтому после перезагрузки на следующем шаге оно пусто — отправляем
// назад, а не показываем форму. Регистрация с адресом, но без токена возвращается на verify
// (ввести код ещё раз), сброс — на шаг email, как требует спека.
export const verifiedGuard: CanActivateFn = (route) => {
  const flow = flowOf(route);
  const state = inject(AuthFlowService).state(flow);
  const router = inject(Router);
  if (state.token() && state.email()) return true;
  return router.createUrlTree([state.email() ? FLOWS[flow].fallbackWithEmail : FLOWS[flow].email]);
};
