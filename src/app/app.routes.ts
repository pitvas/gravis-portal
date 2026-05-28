import { Routes } from '@angular/router';
import { MainLayout } from './components/main-layout/main-layout';
import { AuthLayout } from './components/auth-layout/auth-layout';
import { Category } from './pages/category/category';
import { Cards } from './pages/cards/cards';
import { Login } from './pages/auth/login/login';
import { RegisterEmail } from './pages/auth/register-email/register-email';
import { RegisterVerify } from './pages/auth/register-verify/register-verify';
import { RegisterDetails } from './pages/auth/register-details/register-details';
import { authGuard, publicGuard } from './services/auth.guards';

export const routes: Routes = [
  {
    path: 'auth',
    component: AuthLayout,
    canActivate: [publicGuard],
    children: [
      { path: '', redirectTo: 'login', pathMatch: 'full' },
      { path: 'login', component: Login },
      { path: 'register', redirectTo: 'register/email', pathMatch: 'full' },
      { path: 'register/email', component: RegisterEmail },
      { path: 'register/verify', component: RegisterVerify },
      { path: 'register/details', component: RegisterDetails },
    ],
  },
  {
    path: '',
    component: MainLayout,
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'category', pathMatch: 'full' },
      { path: 'category', component: Category },
      { path: 'category/:id/cards', component: Cards },
    ],
  },
];
