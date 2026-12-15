import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatDialog } from '@angular/material/dialog';
import { ConfirmDialog } from '../confirm-dialog/confirm-dialog';
import { provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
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
