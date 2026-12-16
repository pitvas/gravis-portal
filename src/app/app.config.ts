import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
  provideAppInitializer,
  inject,
} from '@angular/core';
import { provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import { provideRouter } from '@angular/router';

import { routes } from './app.routes';
import { AUTH_INTERCEPTORS } from './services/auth-interceptors';
import { AuthService } from './services/auth';
import { providePageRestore } from './services/page-restore';
import { provideRouteFocus } from './services/route-focus';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withXhr(), withInterceptors(AUTH_INTERCEPTORS)),
    provideRouter(routes),
    provideRouteFocus(),
    providePageRestore(),
    // Тихий /refresh при старте: восстанавливает access-токен из httpOnly-cookie
    // до того как guards запустят навигацию. Без этого перезагрузка выкидывала бы
    // авторизованного пользователя на /auth/login (токен в памяти пуст после reload).
    provideAppInitializer(() => inject(AuthService).init()),
  ],
};
