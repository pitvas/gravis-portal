import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DEFAULT_OPTIONS, MatDialogConfig } from '@angular/material/dialog';
import { routes } from './app.routes';
import { DIALOG_PROVIDERS } from './components/main-layout/dialog-providers';
import { MainLayout } from './components/main-layout/main-layout';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { AuthService } from './services/auth';

interface R {
  path?: string;
  title?: unknown;
  children?: R[];
}
const flat = (rs: R[], prefix = ''): Record<string, unknown> =>
  rs.reduce<Record<string, unknown>>((acc, r) => {
    const full = [prefix, r.path].filter(Boolean).join('/');
    if (r.title) acc[full] = r.title;
    return { ...acc, ...flat(r.children ?? [], full) };
  }, {});

describe('заголовки маршрутов (WCAG 2.4.2)', () => {
  it('у каждой страницы свой title', () => {
    expect(flat(routes as R[])).toEqual({
      'auth/login': 'Log in – Gravis',
      'auth/register/email': 'Create account – Gravis',
      'auth/register/verify': 'Verify your email – Gravis',
      'auth/register/details': 'Your details – Gravis',
      category: 'Categories – Gravis',
      'category/:id/cards': 'Cards – Gravis',
    });
  });
});

describe('диалоги: MAT_DIALOG_DEFAULT_OPTIONS', () => {
  it('ariaModal включён и остальные дефолты MatDialogConfig сохранены', () => {
    TestBed.configureTestingModule({ providers: DIALOG_PROVIDERS });
    const opts = TestBed.inject(MAT_DIALOG_DEFAULT_OPTIONS) as MatDialogConfig;
    expect(opts.ariaModal).toBe(true);
    expect(opts).toEqual({ ...new MatDialogConfig(), ariaModal: true });
    expect(opts.hasBackdrop).toBe(true);
  });

  it('провайдеры действуют внутри MainLayout (где открываются диалоги)', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { currentUser: signal(null) } },
      ],
    });
    const fixture = TestBed.createComponent(MainLayout);
    const opts = fixture.debugElement.injector.get(MAT_DIALOG_DEFAULT_OPTIONS) as MatDialogConfig;
    expect(opts.ariaModal).toBe(true);
  });
});
