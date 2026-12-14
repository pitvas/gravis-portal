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

  it('декоративный круг-«гамбургер» слева скрыт от скринридера', () => {
    create(USER);
    const circle = el().querySelector('div.hidden.md\\:flex')!;
    expect(circle.getAttribute('aria-hidden')).toBe('true');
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
