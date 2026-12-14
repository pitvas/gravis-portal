import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { AuthService } from '../../services/auth';
import { MainLayout } from './main-layout';

describe('MainLayout (drawer)', () => {
  let fixture: ComponentFixture<MainLayout>;
  let viewport: BehaviorSubject<{ matches: boolean }>;

  const burger = () =>
    fixture.nativeElement.querySelector('app-header button[aria-controls]') as HTMLButtonElement;
  const aside = () => fixture.nativeElement.querySelector('aside') as HTMLElement;
  const column = () =>
    fixture.nativeElement.querySelector('app-header').parentElement as HTMLElement;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    viewport = new BehaviorSubject<{ matches: boolean }>({ matches: false });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { currentUser: signal(null) } },
        { provide: BreakpointObserver, useValue: { observe: () => viewport } },
      ],
    });
    fixture = TestBed.createComponent(MainLayout);
    await settle();
  });

  it('гамбургер: aria-expanded отражает drawer, aria-controls указывает на сайдбар', async () => {
    expect(burger().getAttribute('aria-expanded')).toBe('false');
    expect(burger().getAttribute('aria-controls')).toBe(aside().id);
    burger().click();
    await settle();
    expect(burger().getAttribute('aria-expanded')).toBe('true');
    expect(aside().classList).toContain('drawer-open');
    expect(column().hasAttribute('inert')).toBe(true);
  });

  it('шапка без десктопного бренда: он уже есть в сайдбаре', () => {
    const header = fixture.nativeElement.querySelector('app-header') as HTMLElement;
    expect(header.querySelector('div.hidden.md\\:flex')).toBeNull();
    expect(header.querySelector('span')!.classList).toContain('md:hidden');
  });

  it('Esc закрывает drawer и возвращает фокус на гамбургер', async () => {
    burger().click();
    await settle();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle();
    expect(fixture.componentInstance.sidebarOpen()).toBe(false);
    expect(burger().getAttribute('aria-expanded')).toBe('false');
    expect(column().hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(burger());
  });

  it('крестик возвращает фокус на гамбургер', async () => {
    burger().click();
    await settle();
    (aside().querySelector('button[aria-label="Close menu"]') as HTMLButtonElement).click();
    await settle();
    expect(document.activeElement).toBe(burger());
  });

  it('расширение окна до md+ сбрасывает открытый drawer', async () => {
    burger().click();
    await settle();
    viewport.next({ matches: true });
    await settle();
    expect(fixture.componentInstance.sidebarOpen()).toBe(false);
  });
});
