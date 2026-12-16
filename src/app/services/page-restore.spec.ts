import { TestBed } from '@angular/core/testing';
import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { stubWebStorage } from '../testing/memory-storage';
import { providePageRestore } from './page-restore';

describe('providePageRestore', () => {
  let reload: ReturnType<typeof vi.fn>;
  let pathname: string;
  let injector: EnvironmentInjector;

  function pageshow(persisted: boolean): void {
    const e = new Event('pageshow');
    Object.defineProperty(e, 'persisted', { value: persisted });
    window.dispatchEvent(e);
  }

  beforeEach(() => {
    stubWebStorage();
    reload = vi.fn();
    pathname = '/category';
    vi.stubGlobal('location', {
      get pathname() {
        return pathname;
      },
      reload,
    });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    injector = createEnvironmentInjector(
      [providePageRestore()],
      TestBed.inject(EnvironmentInjector),
    );
  });

  afterEach(() => {
    if (!injector.destroyed) injector.destroy();
    vi.unstubAllGlobals();
  });

  it('persisted без сессии на странице приложения: перезагрузка один раз', () => {
    pageshow(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('persisted с сессией: ничего не делает', () => {
    TestBed.inject(AuthService).setAccessToken('tok', {
      name: 'A',
      email: 'a@b.c',
    } as never);
    pageshow(true);
    expect(reload).not.toHaveBeenCalled();
  });

  it('обычный pageshow (не из кэша): ничего не делает', () => {
    pageshow(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it.each(['/auth/register/verify', '/auth'])('persisted на %s: состояние шага не теряем', (p) => {
    pathname = p;
    pageshow(true);
    expect(reload).not.toHaveBeenCalled();
  });

  it('адрес, лишь похожий на /auth (/authors), перезагружается', () => {
    pathname = '/authors';
    pageshow(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('после уничтожения слушатель снят', () => {
    injector.destroy();
    pageshow(true);
    expect(reload).not.toHaveBeenCalled();
  });
});
