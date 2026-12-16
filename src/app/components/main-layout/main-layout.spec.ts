import { Component, OnDestroy, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatDialog } from '@angular/material/dialog';
import { ASSISTANT_CHAT_LOADER, AssistantContent } from '../assistant-panel/assistant-chat-loader';
import { AssistantChat } from '../assistant-chat/assistant-chat';
import { ConfirmDialog } from '../confirm-dialog/confirm-dialog';
import { provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { AssistantPanelState } from '../../services/assistant-panel';
import { AuthService } from '../../services/auth';
import { SearchService } from '../../services/search';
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

describe('MainLayout: поиск', () => {
  let fixture: ComponentFixture<MainLayout>;
  let search: SearchService;

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const fields = () =>
    [...fixture.nativeElement.querySelectorAll('app-search-field')] as HTMLElement[];

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { currentUser: signal(null) } },
        {
          provide: BreakpointObserver,
          useValue: { observe: () => new BehaviorSubject({ matches: false }) },
        },
      ],
    });
    search = TestBed.inject(SearchService);
    search.enter('cards');
    fixture = TestBed.createComponent(MainLayout);
    await settle();
  });

  it('два поля в DOM: шапка (hidden md:block) и drawer (в md:hidden); id и aria-связок нет, кроме строки подсказки drawer', () => {
    const [drawer, header] = fields(); // сайдбар в DOM раньше шапки
    expect(fields()).toHaveLength(2);
    expect(header.closest('app-header')).not.toBeNull();
    expect(header.classList).toContain('hidden');
    expect(drawer.closest('aside')).not.toBeNull();
    expect(drawer.parentElement!.classList).toContain('md:hidden');
    // Постоянный <p role="alert"> есть только в drawer; без подсказки поле на него не ссылается.
    const ariaLinks = '[aria-controls], [aria-labelledby], [aria-describedby]';
    expect(header.querySelector(`[id], ${ariaLinks}`)).toBeNull();
    expect(drawer.querySelector(ariaLinks)).toBeNull();
    expect([...drawer.querySelectorAll('[id]')].map((n) => n.getAttribute('role'))).toEqual([
      'alert',
    ]);
  });

  it('Search в drawer применяет запрос, закрывает меню и возвращает фокус на гамбургер', async () => {
    document.body.appendChild(fixture.nativeElement);
    (
      fixture.nativeElement.querySelector('app-header button[aria-controls]') as HTMLElement
    ).click();
    await settle();
    const input = fields()[0].querySelector('input')!;
    input.value = 'pass';
    input.dispatchEvent(new Event('input'));
    fields()[0]
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();

    expect(search.query()).toBe('pass');
    expect(fixture.componentInstance.sidebarOpen()).toBe(false);
    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector('app-header button[aria-controls]'),
    );
    fixture.nativeElement.remove();
  });

  it('Esc в поле drawer закрывает меню и не меняет запрос', async () => {
    (
      fixture.nativeElement.querySelector('app-header button[aria-controls]') as HTMLElement
    ).click();
    await settle();
    const input = fields()[0].querySelector('input')!;
    input.value = 'draft';
    input.dispatchEvent(new Event('input'));
    await settle();
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    await settle();

    expect(fixture.componentInstance.sidebarOpen()).toBe(false);
    expect(search.query()).toBe('');
    expect(input.value).toBe('');
  });
});

describe('MainLayout: диалоги при уходе со страницы', () => {
  it('уничтожение layout-а закрывает открытый диалог (router.navigate его иначе не закрывает)', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { currentUser: signal(null) } },
        {
          provide: BreakpointObserver,
          useValue: { observe: () => new BehaviorSubject({ matches: false }) },
        },
      ],
    });
    const fixture = TestBed.createComponent(MainLayout);
    fixture.detectChanges();
    await fixture.whenStable();

    // Настоящий MatDialog из инжектора layout-а, как у страниц внутри него.
    const dialog = fixture.debugElement.injector.get(MatDialog);
    dialog.open(ConfirmDialog, { data: { title: 'T', message: 'M' } });
    fixture.detectChanges();
    expect(document.querySelector('mat-dialog-container')).not.toBeNull();

    fixture.destroy();
    await new Promise((r) => setTimeout(r, 400));

    expect(dialog.openDialogs).toHaveLength(0);
    expect(document.querySelector('mat-dialog-container')).toBeNull();
    expect(document.querySelector('.cdk-overlay-backdrop')).toBeNull();
  });
});

describe('MainLayout: диалог смены пароля', () => {
  const USER = { id: 'u1', email: 'ann@lee.co', firstName: 'Ann', lastName: 'Lee' };
  let fixture: ComponentFixture<MainLayout>;

  const el = () => fixture.nativeElement as HTMLElement;
  const avatar = () => el().querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 400));
    fixture.detectChanges();
  };
  const chooseChangePassword = async () => {
    avatar().click();
    fixture.detectChanges();
    [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
      .find((i) => i.textContent!.includes('Change password'))!
      .click();
    await settle();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            currentUser: signal(USER),
            isAuthenticated: signal(true),
            changePassword: vi.fn(),
          },
        },
        {
          provide: BreakpointObserver,
          useValue: { observe: () => new BehaviorSubject({ matches: false }) },
        },
      ],
    });
    fixture = TestBed.createComponent(MainLayout);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    document.querySelectorAll('.cdk-overlay-container').forEach((c) => (c.innerHTML = ''));
  });

  it('пункт меню открывает диалог: ширина, заголовок, Esc закрывает', async () => {
    await chooseChangePassword();

    const container = document.querySelector<HTMLElement>('mat-dialog-container')!;
    expect(container).not.toBeNull();
    expect(container.querySelector('h2')!.textContent).toBe('Change Password');
    const panel = container
      .closest('.cdk-global-overlay-wrapper')!
      .querySelector<HTMLElement>('.cdk-overlay-pane')!;
    expect(panel.style.width).toBe('90vw');
    expect(panel.style.maxWidth).toBe('400px');
  });

  it('фокус после открытия — в «Current password», меню его не перебивает', async () => {
    await chooseChangePassword();
    expect(document.activeElement).toBe(
      document.querySelector('mat-dialog-container input[name="currentPassword"]'),
    );
  });

  it('открывается с restoreFocus на кнопку-аватар', async () => {
    const dialog = fixture.debugElement.injector.get(MatDialog);
    const open = vi.spyOn(dialog, 'open');
    await chooseChangePassword();

    expect(open).toHaveBeenCalledTimes(1);
    const config = open.mock.calls[0][1]!;
    expect(config.restoreFocus).toBe(avatar());
    expect(config.width).toBe('90vw');
    expect(config.maxWidth).toBe('400px');
  });

  it('после закрытия (Cancel) фокус возвращается на кнопку-аватар, а не на body', async () => {
    await chooseChangePassword();
    document
      .querySelector<HTMLButtonElement>('mat-dialog-container button[mat-dialog-close]')!
      .click();
    await settle();

    expect(document.querySelector('mat-dialog-container')).toBeNull();
    expect(document.activeElement).toBe(avatar());
  });

  it('после закрытия по Esc фокус тоже на аватаре', async () => {
    await chooseChangePassword();
    document
      .querySelector('mat-dialog-container')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
    await settle();
    await settle();

    expect(document.querySelector('mat-dialog-container')).toBeNull();
    expect(document.activeElement).toBe(avatar());
  });
});

describe('MainLayout: панель помощника', () => {
  let fixture: ComponentFixture<MainLayout>;
  let desktop: BehaviorSubject<{ matches: boolean }>; // >= 768
  let wide: BehaviorSubject<{ matches: boolean }>; // >= 1024
  let loader: ReturnType<typeof vi.fn>;

  const el = () => fixture.nativeElement as HTMLElement;
  const assistantButton = () =>
    el().querySelector<HTMLButtonElement>('app-header button[aria-label="Assistant"]')!;
  const panel = () => el().querySelector<HTMLElement>('#assistant-panel')!;
  const sidebar = () => el().querySelector<HTMLElement>('app-sidebar')!;
  const header = () => el().querySelector<HTMLElement>('app-header')!;
  const main = () => el().querySelector<HTMLElement>('main')!;
  const backdrop = () => el().querySelector<HTMLElement>('.bg-black\\/40');
  const status = () => el().querySelector<HTMLElement>('[role="status"]')!;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const state = () => fixture.debugElement.injector.get(AssistantPanelState);

  beforeEach(async () => {
    desktop = new BehaviorSubject<{ matches: boolean }>({ matches: true });
    wide = new BehaviorSubject<{ matches: boolean }>({ matches: true });
    loader = vi.fn(() => Promise.resolve(AssistantChat));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { currentUser: signal(null) } },
        {
          provide: BreakpointObserver,
          useValue: { observe: (q: string) => (q.includes('1024') ? wide : desktop) },
        },
        { provide: ASSISTANT_CHAT_LOADER, useValue: loader },
      ],
    });
    fixture = TestBed.createComponent(MainLayout);
    document.body.appendChild(el());
    await settle();
  });

  afterEach(() => el().remove());

  describe('кнопка и оболочка', () => {
    it('кнопка в шапке, колокольчика нет; aria-controls указывает на оболочку, которая есть до открытия', () => {
      expect(assistantButton()).not.toBeNull();
      expect(assistantButton().getAttribute('aria-expanded')).toBe('false');
      expect(assistantButton().getAttribute('aria-controls')).toBe('assistant-panel');
      expect(panel()).not.toBeNull();
      expect(loader).not.toHaveBeenCalled();
    });

    it('клик открывает, повторный закрывает; aria-expanded следует за состоянием', async () => {
      assistantButton().click();
      await settle();
      expect(assistantButton().getAttribute('aria-expanded')).toBe('true');
      expect(panel().classList).toContain('panel-open');
      expect(loader).toHaveBeenCalledTimes(1);
      assistantButton().click();
      await settle();
      expect(assistantButton().getAttribute('aria-expanded')).toBe('false');
      expect(panel().classList).not.toContain('panel-open');
    });

    it('панель стоит после main, а шапка — вне ряда main | панель', () => {
      expect(
        main().compareDocumentPosition(panel()) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(header().contains(panel())).toBe(false);
      expect(main().parentElement).toBe(panel().parentElement!.parentElement);
    });

    it('main — контейнер для container queries и остаётся прокручиваемым', () => {
      expect(main().classList).toContain('@container');
      expect(main().classList).toContain('overflow-y-auto');
      expect(main().getAttribute('tabindex')).toBe('-1');
    });

    it('метка нового: ставится при закрытой панели, открытие её снимает', async () => {
      state().markUnread();
      await settle();
      expect(assistantButton().getAttribute('aria-describedby')).toBe('assistant-new-reply');
      assistantButton().click();
      await settle();
      expect(assistantButton().hasAttribute('aria-describedby')).toBe(false);
    });
  });

  describe('режим сдвига (>= 1024)', () => {
    it('не модальная: aria-modal=false, без затемнения и inert', async () => {
      assistantButton().click();
      await settle();
      expect(panel().getAttribute('aria-modal')).toBe('false');
      expect(backdrop()).toBeNull();
      for (const node of [header(), main(), sidebar(), panel()]) {
        expect(node.closest('[inert]')).toBeNull();
      }
    });
  });

  describe('режим «поверх» (< 1024)', () => {
    beforeEach(async () => {
      wide.next({ matches: false });
      await settle();
      assistantButton().click();
      await settle();
    });

    it('модальная: aria-modal=true, затемнение, inert у шапки, main и sidebar, но не у панели', () => {
      expect(panel().getAttribute('aria-modal')).toBe('true');
      expect(backdrop()!.classList).toContain('bg-black/40');
      expect(header().hasAttribute('inert')).toBe(true);
      expect(main().hasAttribute('inert')).toBe(true);
      expect(sidebar().hasAttribute('inert')).toBe(true);
      expect(panel().closest('[inert]')).toBeNull();
    });

    it('режим «поверх» виден чату через состояние панели; переход через 1024 его меняет', async () => {
      expect(state().overlay()).toBe(true);
      wide.next({ matches: true });
      await settle();
      expect(state().overlay()).toBe(false);
    });

    it('живой регион вне inert-областей и вне скрытой панели', () => {
      expect(status().closest('[inert]')).toBeNull();
      expect(panel().contains(status())).toBe(false);
      expect(status().getAttribute('aria-live')).toBe('polite');
    });

    it('клик по затемнению закрывает, снимает inert и возвращает фокус на кнопку шапки', async () => {
      backdrop()!.click();
      await settle();
      expect(state().open()).toBe(false);
      expect(header().hasAttribute('inert')).toBe(false);
      expect(document.activeElement).toBe(assistantButton());
    });

    it('Esc закрывает и возвращает фокус на кнопку', async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle();
      expect(state().open()).toBe(false);
      expect(document.activeElement).toBe(assistantButton());
    });

    it('кнопка закрытия возвращает фокус на кнопку шапки', async () => {
      panel().querySelector<HTMLButtonElement>('button[aria-label="Close assistant"]')!.click();
      await settle();
      expect(document.activeElement).toBe(assistantButton());
    });

    it('переход через 1024 с открытой панелью её не закрывает и не пересоздаёт чат', async () => {
      const chat = panel().querySelector('app-assistant-chat');
      expect(chat).not.toBeNull();
      wide.next({ matches: true });
      await settle();
      expect(state().open()).toBe(true);
      expect(panel().getAttribute('aria-modal')).toBe('false');
      expect(backdrop()).toBeNull();
      expect(header().hasAttribute('inert')).toBe(false);
      expect(panel().querySelector('app-assistant-chat')).toBe(chat);
      expect(loader).toHaveBeenCalledTimes(1);
    });
  });

  describe('чат живёт при закрытой панели', () => {
    it('закрытие не уничтожает чат, повторное открытие не грузит чанк заново', async () => {
      assistantButton().click();
      await settle();
      const chat = panel().querySelector('app-assistant-chat');
      assistantButton().click();
      await settle();
      expect(panel().querySelector('app-assistant-chat')).toBe(chat);
      assistantButton().click();
      await settle();
      expect(panel().querySelector('app-assistant-chat')).toBe(chat);
      expect(loader).toHaveBeenCalledTimes(1);
    });

    it('уничтожение layout-а уничтожает и чат', async () => {
      let destroyed = 0;
      @Component({ selector: 'app-probe-chat', template: '' })
      class ProbeChat implements AssistantContent, OnDestroy {
        readonly canStartNewChat = signal(false);
        readonly startNewChat = vi.fn();
        readonly setPanelHeading = vi.fn();
        readonly focusInputFromHeading = vi.fn();
        ngOnDestroy(): void {
          destroyed++;
        }
      }
      loader.mockResolvedValue(ProbeChat);
      assistantButton().click();
      await settle();
      assistantButton().click();
      await settle();
      expect(destroyed).toBe(0); // закрытая панель чат не трогает
      fixture.destroy();
      expect(destroyed).toBe(1);
    });
  });

  describe('взаимное закрытие с левым drawer', () => {
    beforeEach(async () => {
      desktop.next({ matches: false });
      wide.next({ matches: false });
      await settle();
    });

    it('открытие панели закрывает drawer', async () => {
      el()
        .querySelector<HTMLButtonElement>('app-header button[aria-controls="app-sidebar"]')!
        .click();
      await settle();
      expect(fixture.componentInstance.sidebarOpen()).toBe(true);
      state().show(); // программное открытие: кнопка шапки при открытом drawer inert
      await settle();
      expect(fixture.componentInstance.sidebarOpen()).toBe(false);
      expect(state().open()).toBe(true);
    });

    it('открытие drawer закрывает панель', async () => {
      assistantButton().click();
      await settle();
      fixture.componentInstance.toggleSidebar();
      await settle();
      expect(state().open()).toBe(false);
      expect(fixture.componentInstance.sidebarOpen()).toBe(true);
    });
  });

  describe('живой регион', () => {
    it('постоянный role=status, пустой до событий, показывает объявление', async () => {
      expect(status().textContent!.trim()).toBe('');
      state().announce('Assistant is replying');
      await settle();
      expect(status().textContent!.trim()).toBe('Assistant is replying');
    });

    it('слышен и при закрытой панели: не внутри панели и не в inert', () => {
      expect(status().closest('[inert]')).toBeNull();
      expect(panel().contains(status())).toBe(false);
    });
  });
});
