import {
  DestroyRef,
  EnvironmentProviders,
  Injector,
  afterNextRender,
  inject,
  provideEnvironmentInitializer,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

// SPA не перезагружает страницу, поэтому после перехода фокус остаётся на
// удалённом элементе (то есть в body), а скринридер молчит о новой странице
// (WCAG 2.4.3). Переносим фокус на h1 новой страницы (если его нет — на сам main).
export function focusPageHeading(doc: Document): void {
  const target =
    doc.querySelector<HTMLElement>('main h1') ?? doc.querySelector<HTMLElement>('main');
  if (!target) return;
  // tabindex=-1: элемент фокусируется программно, но не попадает в Tab-порядок.
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
}

const pathOf = (url: string): string => url.split(/[?#]/)[0];

export function provideRouteFocus(): EnvironmentProviders {
  return provideEnvironmentInitializer(() => {
    const router = inject(Router);
    const doc = inject(DOCUMENT);
    const injector = inject(Injector);
    let previousPath: string | null = null;

    // eslint-disable-next-line no-restricted-syntax -- общий слушатель роутера на всё приложение: компонента, который бы подписывался, нет
    router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((e) => {
        const path = pathOf(e.urlAfterRedirects);
        const isFirst = previousPath === null;
        const samePath = path === previousPath;
        previousPath = path;
        // Первая навигация — загрузка страницы: фокус остаётся у браузера. Смена
        // только query/fragment — та же страница, фокус у пользователя не крадём.
        if (isFirst || samePath) return;
        // Ждём рендер: на NavigationEnd шаблон новой страницы ещё может быть не в DOM.
        afterNextRender(() => focusPageHeading(doc), { injector });
      });
  });
}
