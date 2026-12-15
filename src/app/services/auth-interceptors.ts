import { HttpInterceptorFn } from '@angular/common/http';
import { authLockInterceptor } from './auth-lock';
import { authInterceptor } from './auth.interceptor';

// Порядок важен: authLockInterceptor идёт ПОСЛЕ authInterceptor, то есть ближе к сети. Замок
// вкладок оборачивает только сам запрос; на 401 он уже отпущен, когда authInterceptor зовёт
// refresh (тот ждёт тот же замок). В обратном порядке refresh ждал бы замок, который держит
// 401-запрос, и оба зависли бы. Список вынесен из app.config.ts, чтобы тесты брали ровно его.
export const AUTH_INTERCEPTORS: HttpInterceptorFn[] = [authInterceptor, authLockInterceptor];
