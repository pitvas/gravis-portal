import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AuthService } from '../../services/auth';
import { Header } from './header';

const USER = { id: 'u1', email: 'ann@lee.co', firstName: 'Ann', lastName: 'Lee' };

describe('Header (доступность)', () => {
  let fixture: ComponentFixture<Header>;
  const el = () => fixture.nativeElement as HTMLElement;

  function create(user: typeof USER | null, inputs: Record<string, boolean> = {}): void {
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { currentUser: signal(user) } }],
    });
    fixture = TestBed.createComponent(Header);
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
  }

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((c) => (c.innerHTML = ''));
  });

  it('поиск-заглушка: контейнер inert и aria-hidden (вне Tab и дерева доступности)', () => {
    create(USER, { showSearch: true });
    const input = el().querySelector('input')!;
    const box = input.parentElement!;
    expect(box.hasAttribute('inert')).toBe(true);
    expect(box.getAttribute('aria-hidden')).toBe('true');
  });

  it('колокольчик: aria-hidden, без cursor-pointer', () => {
    create(USER, { showNotifications: true });
    const bell = el().querySelector('[aria-hidden="true"].rounded-full.bg-primary-100')!;
    expect(bell).not.toBeNull();
    expect(bell.className).not.toContain('cursor-pointer');
  });

  it('декоративный круг слева скрыт от скринридера и содержит молнию, а не «гамбургер»', () => {
    create(USER);
    const circle = el().querySelector('div.hidden.md\\:flex')!;
    expect(circle.getAttribute('aria-hidden')).toBe('true');
    const d = circle.querySelector('path')!.getAttribute('d');
    expect(d).toBe('M13 10V3L4 14h7v7l9-11h-7z');
    expect(d).not.toBe('M4 6h16M4 12h16M4 18h16');
  });

  it('по умолчанию «Gravis» не скрыт на md+', () => {
    create(USER);
    expect(el().querySelector('span')!.classList).not.toContain('md:hidden');
  });

  it('showDesktopBrand=false: круга нет, «Gravis» скрыт на md+ (виден на мобильном)', () => {
    create(USER, { showDesktopBrand: false });
    expect(el().querySelector('div.hidden.md\\:flex')).toBeNull();
    const name = el().querySelector('span')!;
    expect(name.textContent).toContain('Gravis');
    expect(name.classList).toContain('md:hidden');
  });

  it('showDesktopBrand=false не затрагивает гамбургер', () => {
    create(USER, { showDesktopBrand: false, showMenuButton: true });
    expect(
      el().querySelector('button[aria-controls], button[aria-label="Toggle navigation menu"]'),
    ).not.toBeNull();
  });

  it('аватар: aria-label содержит имя и email', () => {
    create(USER, { showUserMenu: true });
    const avatar = el().querySelector('button[aria-haspopup="menu"]')!;
    expect(avatar.getAttribute('aria-label')).toBe('Account menu for Ann Lee (ann@lee.co)');
  });

  it('меню аккаунта: блок с именем и email скрыт от AT, виден визуально; в role=menu только Sign out', () => {
    create(USER, { showUserMenu: true });
    el().querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click();
    fixture.detectChanges();
    const panel = document.querySelector('[role="menu"]')!;
    const info = panel.querySelector('[aria-hidden="true"]')!;
    expect(info.textContent).toContain('Ann Lee');
    expect(info.textContent).toContain('ann@lee.co');
    const items = panel.querySelectorAll('[role="menuitem"]');
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toContain('Sign out');
  });

  it('режим AuthLayout: ни поиска, ни колокольчика, ни аватара', () => {
    create(null);
    expect(el().querySelector('input')).toBeNull();
    expect(el().querySelector('button[aria-haspopup="menu"]')).toBeNull();
  });
});
