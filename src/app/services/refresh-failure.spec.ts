import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { stubWebStorage } from '../testing/memory-storage';
import { AuthService } from './auth';
import { handleRefreshFailure } from './refresh-failure';

describe('handleRefreshFailure', () => {
  let auth: AuthService;
  let navigate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    stubWebStorage();
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate } },
      ],
    });
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('очищает сессию, уходит на логин; 401 от /refresh — «сессия истекла»', () => {
    const clear = vi.spyOn(auth, 'clearSession');
    handleRefreshFailure(auth, TestBed.inject(Router), { status: 401 });
    expect(clear).toHaveBeenCalledTimes(1);
    expect(auth.sessionExpired()).toBe(true);
    expect(navigate).toHaveBeenCalledWith(['/auth/login']);
  });

  it('сетевой сбой: без сообщения о конце сессии', () => {
    handleRefreshFailure(auth, TestBed.inject(Router), new Error('offline'));
    expect(auth.sessionExpired()).toBe(false);
  });

  it('одна и та же ошибка обрабатывается один раз, разные — каждая', () => {
    const clear = vi.spyOn(auth, 'clearSession');
    const router = TestBed.inject(Router);
    const shared = { status: 401 };
    handleRefreshFailure(auth, router, shared);
    handleRefreshFailure(auth, router, shared);
    expect(clear).toHaveBeenCalledTimes(1);
    handleRefreshFailure(auth, router, { status: 401 });
    expect(clear).toHaveBeenCalledTimes(2);
  });

  it('значение не-объект обрабатывается каждый раз', () => {
    const clear = vi.spyOn(auth, 'clearSession');
    const router = TestBed.inject(Router);
    handleRefreshFailure(auth, router, 'boom');
    handleRefreshFailure(auth, router, 'boom');
    expect(clear).toHaveBeenCalledTimes(2);
    expect(auth.sessionExpired()).toBe(false);
  });
});
