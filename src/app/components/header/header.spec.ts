import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { MatMenuTrigger } from '@angular/material/menu';
import { stubWebStorage } from '../../testing/memory-storage';
import { AuthService } from '../../services/auth';
import { SearchService } from '../../services/search';
import { Header } from './header';

const USER = { id: 'u1', email: 'ann@lee.co', firstName: 'Ann', lastName: 'Lee' };

describe('Header (доступность)', () => {
  let fixture: ComponentFixture<Header>;
  const el = () => fixture.nativeElement as HTMLElement;

  function create(user: typeof USER | null, inputs: Record<string, boolean | string> = {}): void {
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

  describe('поиск', () => {
    it('поле рабочее: не inert и не aria-hidden, с именем по области страницы', () => {
      create(USER, { showSearch: true });
      TestBed.inject(SearchService).enter('cards');
      fixture.detectChanges();
      const input = el().querySelector('input')!;
      expect(input.closest('[inert]')).toBeNull();
      expect(input.closest('[aria-hidden="true"]')).toBeNull();
      expect(input.getAttribute('aria-label')).toBe('Search cards');
    });

    it('поле только на md+ (hidden md:block), чтобы не дублировать drawer', () => {
      create(USER, { showSearch: true });
      const host = el().querySelector('app-search-field')!;
      expect(host.classList).toContain('hidden');
      expect(host.classList).toContain('md:block');
    });

    it('режим AuthLayout: поиска нет', () => {
      create(null);
      expect(el().querySelector('app-search-field')).toBeNull();
    });
  });

  describe('кнопка помощника', () => {
    const button = () => el().querySelector<HTMLButtonElement>('button[aria-label="Assistant"]')!;

    it('колокольчика нет, кнопка настоящая: <button>, имя «Assistant», вне aria-hidden', () => {
      create(USER, { showAssistant: true });
      expect(el().querySelector('[aria-hidden="true"].rounded-full.bg-primary-100')).toBeNull();
      expect(button().type).toBe('button');
      expect(button().closest('[aria-hidden="true"]')).toBeNull();
    });

    it('иконка — речевой пузырь, aria-hidden, внутри кнопки', () => {
      create(USER, { showAssistant: true });
      const svg = button().querySelector('svg')!;
      expect(svg.getAttribute('aria-hidden')).toBe('true');
      expect(svg.querySelector('path')!.getAttribute('d')).toBe(
        'M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z',
      );
    });

    it('aria-expanded и aria-controls отражают входы', () => {
      create(USER, { showAssistant: true });
      fixture.componentRef.setInput('assistantControls', 'assistant-panel');
      fixture.detectChanges();
      expect(button().getAttribute('aria-expanded')).toBe('false');
      expect(button().getAttribute('aria-controls')).toBe('assistant-panel');
      fixture.componentRef.setInput('assistantOpen', true);
      fixture.detectChanges();
      expect(button().getAttribute('aria-expanded')).toBe('true');
    });

    it('закрыта: primary-100 / primary-500; открыта: primary-500 / белый', () => {
      create(USER, { showAssistant: true });
      expect(button().classList).toContain('bg-primary-100');
      expect(button().classList).toContain('text-primary-500');
      fixture.componentRef.setInput('assistantOpen', true);
      fixture.detectChanges();
      expect(button().classList).toContain('bg-primary-500');
      expect(button().classList).toContain('text-white');
      expect(button().classList).not.toContain('bg-primary-100');
    });

    it('клик отдаёт assistantToggle', () => {
      create(USER, { showAssistant: true });
      let toggles = 0;
      fixture.componentInstance.assistantToggle.subscribe(() => toggles++);
      button().click();
      expect(toggles).toBe(1);
    });

    it('метка нового: точка aria-hidden и aria-describedby на sr-only «New reply», только пока метка видна', () => {
      create(USER, { showAssistant: true });
      expect(button().hasAttribute('aria-describedby')).toBe(false);
      expect(el().querySelector('.ring-white')).toBeNull();

      fixture.componentRef.setInput('assistantUnread', true);
      fixture.detectChanges();
      const id = button().getAttribute('aria-describedby')!;
      const desc = el().querySelector(`#${id}`)!;
      expect(desc.textContent!.trim()).toBe('New reply');
      expect(desc.classList).toContain('sr-only');
      expect(el().querySelector('.ring-white')!.getAttribute('aria-hidden')).toBe('true');
    });

    it('метка не показывается при открытой панели', () => {
      create(USER, { showAssistant: true });
      fixture.componentRef.setInput('assistantUnread', true);
      fixture.componentRef.setInput('assistantOpen', true);
      fixture.detectChanges();
      expect(button().hasAttribute('aria-describedby')).toBe(false);
    });

    it('focusAssistantButton ставит фокус на кнопку', () => {
      create(USER, { showAssistant: true });
      document.body.appendChild(el());
      fixture.componentInstance.focusAssistantButton();
      expect(document.activeElement).toBe(button());
      el().remove();
    });

    it('без showAssistant (AuthLayout) кнопки нет', () => {
      create(null);
      expect(el().querySelector('button[aria-label="Assistant"]')).toBeNull();
    });

    it('кнопка стоит левее аватара', () => {
      create(USER, { showAssistant: true, showUserMenu: true });
      const nodes = [...el().querySelectorAll('button')];
      expect(nodes.indexOf(button())).toBeLessThan(
        nodes.findIndex((b) => b.getAttribute('aria-haspopup') === 'menu'),
      );
    });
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

  it('меню аккаунта: блок с именем и email скрыт от AT, виден визуально; в role=menu два пункта', () => {
    create(USER, { showUserMenu: true });
    el().querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click();
    fixture.detectChanges();
    const panel = document.querySelector('[role="menu"]')!;
    const info = panel.querySelector('[aria-hidden="true"]')!;
    expect(info.textContent).toContain('Ann Lee');
    expect(info.textContent).toContain('ann@lee.co');
    const items = panel.querySelectorAll('[role="menuitem"]');
    // «Change password» стоит над «Sign out»; в тексте пункта первым идёт имя иконки.
    expect([...items].map((i) => i.textContent!.replace(/\s+/g, ' ').trim())).toEqual([
      'lockChange password',
      'logoutSign out',
    ]);
  });

  describe('«Change password»', () => {
    const openMenu = () => {
      el().querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click();
      fixture.detectChanges();
    };
    const changePasswordItem = () =>
      [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find((i) =>
        i.textContent!.includes('Change password'),
      )!;

    it('выбор пункта сообщает MainLayout-у кнопку-аватар, когда меню уже закрыто', async () => {
      create(USER, { showUserMenu: true });
      const requested = vi.fn();
      fixture.componentInstance.changePasswordRequested.subscribe(requested);
      openMenu();

      changePasswordItem().click();
      // Не раньше закрытия меню: иначе Material вернул бы фокус на аватар поверх диалога.
      expect(requested).not.toHaveBeenCalled();
      await Promise.resolve();

      expect(requested).toHaveBeenCalledTimes(1);
      expect(requested).toHaveBeenCalledWith(el().querySelector('button[aria-haspopup="menu"]'));
    });

    it('закрытие меню без выбора пункта (Esc) ничего не сообщает', async () => {
      create(USER, { showUserMenu: true });
      const requested = vi.fn();
      fixture.componentInstance.changePasswordRequested.subscribe(requested);
      openMenu();

      document
        .querySelector('[role="menu"]')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
      fixture.detectChanges();
      await Promise.resolve();

      // Меню действительно закрылось, а событие не ушло.
      expect(
        el().querySelector('button[aria-haspopup="menu"]')!.getAttribute('aria-expanded'),
      ).toBe('false');
      expect(requested).not.toHaveBeenCalled();
    });

    it('пункт не вызывает logout', async () => {
      const logout = vi.fn();
      TestBed.configureTestingModule({
        providers: [{ provide: AuthService, useValue: { currentUser: signal(USER), logout } }],
      });
      fixture = TestBed.createComponent(Header);
      fixture.componentRef.setInput('showUserMenu', true);
      fixture.detectChanges();
      openMenu();
      changePasswordItem().click();
      await Promise.resolve();
      expect(logout).not.toHaveBeenCalled();
    });
  });

  describe('«Sign out»', () => {
    let http: HttpTestingController;
    let hrefs: string[];

    beforeEach(() => {
      stubWebStorage();
      // jsdom не выполняет навигацию: подменяем location заглушкой, которая
      // записывает адреса из location.replace (присваивание href выход не использует) (код прода при этом не меняется).
      hrefs = [];
      vi.stubGlobal('location', {
        replace: (v: string) => {
          hrefs.push(v);
        },
      });
      TestBed.configureTestingModule({
        providers: [provideHttpClient(withXhr()), provideHttpClientTesting()],
      });
      const auth = TestBed.inject(AuthService);
      auth.setAccessToken('tok', USER);
      http = TestBed.inject(HttpTestingController);
      fixture = TestBed.createComponent(Header);
      fixture.componentRef.setInput('showUserMenu', true);
      fixture.detectChanges();
    });

    afterEach(() => {
      http.verify();
      vi.unstubAllGlobals();
    });

    const signOut = () => {
      el().querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click();
      fixture.detectChanges();
      [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
        .find((i) => i.textContent!.includes('Sign out'))!
        .click();
    };

    it('успех: один POST /api/auth/logout, редирект только после ответа', () => {
      signOut();
      const req = http.expectOne('/api/auth/logout');
      expect(req.request.method).toBe('POST');
      expect(hrefs).toEqual([]);

      req.flush({});

      expect(hrefs).toEqual(['/auth/login']);
    });

    it('ошибка сервера: редирект всё равно происходит', () => {
      signOut();
      http
        .expectOne('/api/auth/logout')
        .flush({ message: 'boom' }, { status: 500, statusText: 'Server Error' });

      expect(hrefs).toEqual(['/auth/login']);
    });

    it('повторный вызов, пока запрос в пути, второго запроса не шлёт', () => {
      signOut();
      fixture.componentInstance.onLogout();
      fixture.componentInstance.onLogout();

      http.expectOne('/api/auth/logout').flush({});
      expect(hrefs).toEqual(['/auth/login']);
    });

    it('fixture.destroy() во время запроса: запрос не отменяется, сессия очищена, редирект выполнен', () => {
      const auth = TestBed.inject(AuthService);
      signOut();
      const req = http.expectOne('/api/auth/logout');

      fixture.destroy();
      expect(req.cancelled).toBe(false);

      req.flush({});

      expect(auth.currentUser()).toBeNull();
      expect(hrefs).toEqual(['/auth/login']);
    });
  });

  it('режим AuthLayout: ни поиска, ни помощника, ни аватара', () => {
    create(null);
    expect(el().querySelector('input')).toBeNull();
    expect(el().querySelector('button[aria-haspopup="menu"]')).toBeNull();
  });

  describe('демо-аккаунт', () => {
    const NOW = Date.parse('2026-12-16T10:00:00Z');
    const demoUser = (leftMs: number) => ({
      id: 'd1',
      email: 'demo-1@demo.invalid',
      firstName: 'Demo',
      lastName: 'User',
      demoExpiresAt: new Date(NOW + leftMs).toISOString(),
    });
    const H = 3_600_000;
    const M = 60_000;
    let http: HttpTestingController;
    let hrefs: string[];

    function setup(leftMs = 23 * H + 59 * M): AuthService {
      stubWebStorage();
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(NOW);
      hrefs = [];
      vi.stubGlobal('location', {
        replace: (v: string) => {
          hrefs.push(v);
        },
      });
      TestBed.configureTestingModule({
        providers: [provideHttpClient(withXhr()), provideHttpClientTesting()],
      });
      const auth = TestBed.inject(AuthService);
      auth.setAccessToken('tok', demoUser(leftMs));
      http = TestBed.inject(HttpTestingController);
      fixture = TestBed.createComponent(Header);
      fixture.componentRef.setInput('showUserMenu', true);
      fixture.detectChanges();
      return auth;
    }

    afterEach(() => {
      http?.verify();
      vi.useRealTimers();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    const avatar = () => el().querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
    const openMenu = () => {
      avatar().click();
      fixture.detectChanges();
    };
    const closeMenu = async () => {
      fixture.debugElement
        .query(By.directive(MatMenuTrigger))
        .injector.get(MatMenuTrigger)
        .closeMenu();
      fixture.detectChanges();
      await fixture.whenStable();
    };
    const items = () => [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
    const item = (text: string) => items().find((i) => i.textContent!.includes(text))!;
    const block = () => document.querySelector('[role="menu"] [aria-hidden="true"]') as HTMLElement;

    it('на аватаре буква «D», имя по aria-label — «Demo account» (без email и срока)', () => {
      setup();
      expect(avatar().textContent!.trim()).toBe('D');
      expect(avatar().getAttribute('aria-label')).toBe('Account menu for Demo account');
    });

    it('меню: «Demo account», срок, «Create account», «Leave demo»; нет email, «Change password», «Sign out»', () => {
      setup();
      openMenu();
      const text = document.querySelector('[role="menu"]')!.textContent!;
      expect(text).toContain('Demo account');
      expect(text).toContain('Deleted in 23 hours');
      expect(text).not.toContain('demo-1@demo.invalid');
      expect(text).not.toContain('Change password');
      expect(text).not.toContain('Sign out');
      expect(items().map((i) => i.textContent!.replace(/\s+/g, ''))).toEqual([
        'person_addCreateaccount',
        'logoutLeavedemo',
      ]);
      expect(items()[0].querySelector('mat-icon')!.textContent).toBe('person_add');
      expect(items()[1].querySelector('mat-icon')!.textContent).toBe('logout');
    });

    it('блок остаётся aria-hidden, а первый пункт ссылается на заголовок и срок', () => {
      setup();
      openMenu();
      expect(block().getAttribute('aria-hidden')).toBe('true');
      const ids = items()[0].getAttribute('aria-describedby')!.split(' ');
      expect(ids.length).toBe(2);
      const described = ids.map((id) => document.getElementById(id)!);
      expect(described.every((n) => block().contains(n))).toBe(true);
      expect(described.map((n) => n.textContent!.trim())).toEqual([
        'Demo account',
        'Deleted in 23 hours',
      ]);
    });

    it.each([
      ['23 ч 59 мин', 23 * H + 59 * M, 'Deleted in 23 hours'],
      ['1 ч 59 мин', H + 59 * M, 'Deleted in 1 hour'],
      ['59 мин', 59 * M, 'Deleted in 59 minutes'],
      ['30 с', 30_000, 'Deleted in 1 minute'],
    ])('срок при открытии: %s -> «%s»', (_n, left, text) => {
      setup(left);
      openMenu();
      expect(block().textContent).toContain(text);
    });

    it('срок пересчитывается при каждом открытии меню', async () => {
      setup(3 * H + 30 * M);
      openMenu();
      expect(block().textContent).toContain('Deleted in 3 hours');
      await closeMenu();

      vi.setSystemTime(NOW + 2 * H + 31 * M);
      openMenu();
      expect(block().textContent).toContain('Deleted in 59 minutes');
    });

    it('срок готов раньше, чем первый пункт получил фокус', async () => {
      setup(5 * H + 10 * M);
      const seen: string[] = [];
      const realFocus = HTMLElement.prototype.focus;
      vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (
        this: HTMLElement,
        ...args: [FocusOptions?]
      ) {
        if (this.getAttribute('role') === 'menuitem') {
          const left = document.getElementById(
            this.getAttribute('aria-describedby')!.split(' ')[1],
          );
          seen.push(left!.textContent!.trim());
        }
        return realFocus.apply(this, args);
      });
      openMenu();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(seen.length).toBeGreaterThan(0);
      expect(seen[0]).toBe('Deleted in 5 hours');
    });

    describe.each([
      ['Leave demo', '/auth/login'],
      ['Create account', '/auth/register/email'],
    ])('«%s»', (label, target) => {
      it('один POST /api/auth/logout без вопроса, затем переход после ответа', () => {
        const auth = setup();
        openMenu();
        item(label).click();
        const req = http.expectOne('/api/auth/logout');
        expect(req.request.method).toBe('POST');
        expect(hrefs).toEqual([]);
        req.flush({});
        expect(hrefs).toEqual([target]);
        expect(auth.currentUser()).toBeNull();
        expect(document.querySelector('mat-dialog-container')).toBeNull();
      });

      it('ошибка запроса: локальная сессия очищена, переход состоится', () => {
        const auth = setup();
        openMenu();
        item(label).click();
        http.expectOne('/api/auth/logout').flush({}, { status: 500, statusText: 'x' });
        expect(auth.currentUser()).toBeNull();
        expect(auth.token()).toBeNull();
        expect(hrefs).toEqual([target]);
      });

      it('запрос не отменяется уничтожением Header', () => {
        setup();
        openMenu();
        item(label).click();
        const req = http.expectOne('/api/auth/logout');
        fixture.destroy();
        expect(req.cancelled).toBe(false);
        req.flush({});
        expect(hrefs).toEqual([target]);
      });
    });

    it('пока выход в пути, пункты disabled и второй POST не уходит', async () => {
      setup();
      openMenu();
      item('Leave demo').click();
      fixture.detectChanges();
      await closeMenu();
      openMenu();
      expect(items().every((i) => i.disabled || i.getAttribute('aria-disabled') === 'true')).toBe(
        true,
      );
      fixture.componentInstance.onLogout('/auth/register/email');
      http.expectOne('/api/auth/logout').flush({});
      expect(hrefs).toEqual(['/auth/login']);
    });
  });

  it('обычный аккаунт: меню прежнее, «Create account» и «Leave demo» нет', () => {
    create(USER, { showUserMenu: true });
    el().querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click();
    fixture.detectChanges();
    const text = document.querySelector('[role="menu"]')!.textContent!;
    expect(text).toContain('Change password');
    expect(text).toContain('Sign out');
    expect(text).not.toContain('Leave demo');
    expect(text).not.toContain('Create account');
    expect(text).not.toContain('Deleted in');
  });
});
