import {
  DestroyRef,
  EnvironmentProviders,
  inject,
  provideEnvironmentInitializer,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent } from 'rxjs';
import { AuthService } from './auth';

// /auth и /auth/..., но не /authors.
const isAuthPath = (path: string): boolean => path === '/auth' || path.startsWith('/auth/');

// Браузер может вернуть страницу по «Назад» из back/forward cache: снимок вместе с
// состоянием JS, без навигации Angular, так что authGuard не запускается. После выхода
// это прежняя страница с очищенной сессией. Перезагрузка заново спросит /refresh при
// init(), а дальше решит authGuard. Страницы /auth/* не трогаем: состояние шагов
// регистрации и сброса живёт в памяти, и reload его потеряет.
export function providePageRestore(): EnvironmentProviders {
  return provideEnvironmentInitializer(() => {
    const auth = inject(AuthService);
    const win = inject(DOCUMENT).defaultView;
    if (!win) return;

    // eslint-disable-next-line no-restricted-syntax -- общий слушатель окна на всё приложение: компонента, который бы подписывался, нет
    fromEvent<PageTransitionEvent>(win, 'pageshow')
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((event) => {
        if (!event.persisted || auth.isAuthenticated()) return;
        if (isAuthPath(win.location.pathname)) return;
        win.location.reload();
      });
  });
}
