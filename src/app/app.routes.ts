import { Routes } from '@angular/router';
import {
  authGuard,
  pendingEmailGuard,
  publicGuard,
  emailVerifiedGuard,
} from './services/auth.guards';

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
        loadComponent: () => import('./pages/auth/login/login').then((m) => m.Login),
      },
      { path: 'register', redirectTo: 'register/email', pathMatch: 'full' },
      {
        path: 'register/email',
        loadComponent: () =>
          import('./pages/auth/register-email/register-email').then((m) => m.RegisterEmail),
      },
      {
        path: 'register/verify',
        canActivate: [pendingEmailGuard],
        loadComponent: () =>
          import('./pages/auth/register-verify/register-verify').then((m) => m.RegisterVerify),
      },
      {
        path: 'register/details',
        canActivate: [emailVerifiedGuard],
        loadComponent: () =>
          import('./pages/auth/register-details/register-details').then((m) => m.RegisterDetails),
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
        loadComponent: () => import('./pages/category/category').then((m) => m.Category),
      },
      {
        path: 'category/:id/cards',
        loadComponent: () => import('./pages/cards/cards').then((m) => m.Cards),
      },
    ],
  },
];
