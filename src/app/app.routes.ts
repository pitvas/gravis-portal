import { Routes } from '@angular/router';
import { authGuard, pendingEmailGuard, publicGuard, verifiedGuard } from './services/auth.guards';

// Страницы и layout-ы грузятся лениво (loadComponent): при eager-импортах весь
// Material (dialog, menu, snackbar, card) попадает в initial-чанк, и сборка
// вылетает за бюджет 500 kB, объявленный в angular.json.
export const routes: Routes = [
  {
    path: 'auth',
    loadComponent: () => import('./components/auth-layout/auth-layout').then((m) => m.AuthLayout),
    canActivate: [publicGuard],
    children: [
      { path: '', redirectTo: 'login', pathMatch: 'full' },
      {
        path: 'login',
        title: 'Log in – Gravis',
        loadComponent: () => import('./pages/auth/login/login').then((m) => m.Login),
      },
      { path: 'register', redirectTo: 'register/email', pathMatch: 'full' },
      // Шаги email и verify общие для регистрации и сброса: data.flow выбирает тексты,
      // запросы и следующий маршрут. Состояние флоу раздельное (AuthFlowService).
      {
        path: 'register/email',
        title: 'Create account – Gravis',
        data: { flow: 'register' },
        loadComponent: () => import('./pages/auth/auth-email/auth-email').then((m) => m.AuthEmail),
      },
      {
        path: 'register/verify',
        title: 'Verify your email – Gravis',
        data: { flow: 'register' },
        canActivate: [pendingEmailGuard],
        loadComponent: () =>
          import('./pages/auth/auth-verify/auth-verify').then((m) => m.AuthVerify),
      },
      {
        path: 'register/details',
        title: 'Your details – Gravis',
        data: { flow: 'register' },
        canActivate: [verifiedGuard],
        loadComponent: () =>
          import('./pages/auth/register-details/register-details').then((m) => m.RegisterDetails),
      },
      { path: 'reset', redirectTo: 'reset/email', pathMatch: 'full' },
      {
        path: 'reset/email',
        title: 'Reset password – Gravis',
        data: { flow: 'reset' },
        loadComponent: () => import('./pages/auth/auth-email/auth-email').then((m) => m.AuthEmail),
      },
      {
        path: 'reset/verify',
        title: 'Check your email – Gravis',
        data: { flow: 'reset' },
        canActivate: [pendingEmailGuard],
        loadComponent: () =>
          import('./pages/auth/auth-verify/auth-verify').then((m) => m.AuthVerify),
      },
      {
        path: 'reset/password',
        title: 'New password – Gravis',
        data: { flow: 'reset' },
        canActivate: [verifiedGuard],
        loadComponent: () =>
          import('./pages/auth/reset-password/reset-password').then((m) => m.ResetPassword),
      },
    ],
  },
  {
    path: '',
    loadComponent: () => import('./components/main-layout/main-layout').then((m) => m.MainLayout),
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'category', pathMatch: 'full' },
      {
        path: 'category',
        title: 'Categories – Gravis',
        loadComponent: () => import('./pages/category/category').then((m) => m.Category),
      },
      {
        path: 'category/:id/cards',
        title: 'Cards – Gravis',
        loadComponent: () => import('./pages/cards/cards').then((m) => m.Cards),
      },
    ],
  },
];
