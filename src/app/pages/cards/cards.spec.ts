import { ComponentFixture } from '@angular/core/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MatDialog } from '@angular/material/dialog';
import { MatTooltip } from '@angular/material/tooltip';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { EMPTY, Subject, of } from 'rxjs';
import { CardsService } from '../../services/cards';
import { AddCardDialog, AddCardDialogData } from '../../components/add-card-dialog/add-card-dialog';
import { ConfirmDialog } from '../../components/confirm-dialog/confirm-dialog';
import { NotifyService } from '../../services/notify';
import { PlayDialog } from '../../components/play-dialog/play-dialog';
import { Cards } from './cards';

describe('Cards: открытие PlayDialog', () => {
  it('передаёт restoreFocus = кнопка Play (пункт меню к моменту закрытия уничтожен)', async () => {
    const open = vi.fn();
    const cards = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [
        `${i}`,
        { title: `t${i}`, definition: `d${i}`, notes: '' },
      ]),
    );
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialog, useValue: { open } },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'c1' })) } },
        {
          provide: CardsService,
          useValue: {
            cards: signal(cards),
            shown: signal(cards),
            isLoading: signal(false),
            hasError: signal(false),
            shownLoading: signal(false),
            shownError: signal(false),
            isSearching: signal(false),
            searchPending: signal(false),
            searchQuery: signal(''),
            found: signal({}),
            loadCards: vi.fn(() => EMPTY),
            search: vi.fn(() => EMPTY),
            resetSearch: vi.fn(),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(Cards);
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.onPlayModeThird();

    const [component, config] = open.mock.calls[0];
    expect(component).toBe(PlayDialog);
    const playButton = (fixture.nativeElement as HTMLElement).querySelector(
      'button[aria-haspopup="menu"]',
    );
    expect(playButton).not.toBeNull();
    expect(config.restoreFocus).toBe(playButton);
    expect(config.data.quiz).toBe(true);
  });
});

const API = '/api/cards/c1';
const makeCards = (n: number, notes = '') =>
  Object.fromEntries(
    Array.from({ length: n }, (_, i) => [
      `k${i}`,
      { title: `title${i}`, definition: `def${i}`, notes: i === 0 ? notes : '' },
    ]),
  );

describe('Cards (страница, доступность)', () => {
  let fixture: ComponentFixture<Cards>;
  let component: Cards;
  let httpMock: HttpTestingController;
  let open: ReturnType<typeof vi.fn>;
  let success: ReturnType<typeof vi.fn>;
  let error: ReturnType<typeof vi.fn>;

  const el = () => fixture.nativeElement as HTMLElement;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const status = () => el().querySelector('[role="status"]')!.textContent!.trim();
  const edit = (id: string) => el().querySelector<HTMLElement>(`button[data-id="${id}"]`);
  const playButton = () => el().querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
  const addButton = () =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent!.includes('Add Card'))!;

  async function create(cards: Record<string, unknown> = makeCards(3)): Promise<void> {
    fixture = TestBed.createComponent(Cards);
    component = fixture.componentInstance;
    fixture.detectChanges();
    httpMock.expectOne(API).flush(cards);
    await settle();
  }

  async function deleteCard(id: string): Promise<void> {
    component.onDeleteCard(id, id);
    httpMock.expectOne(`${API}/${id}`).flush({ success: true });
    await settle();
  }

  beforeEach(() => {
    open = vi.fn(() => ({ afterClosed: () => of(true) }));
    success = vi.fn();
    error = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: MatDialog, useValue: { open } },
        { provide: NotifyService, useValue: { success, error } },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'c1' })) } },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('карточки — ul[role=list] > li, заголовок h2 идёт в DOM раньше кнопок', async () => {
    await create();
    const items = el().querySelectorAll('ul[role="list"] > li');
    expect(items).toHaveLength(3);
    const first = items[0];
    expect(first.querySelector('h3')).toBeNull();
    const children = Array.from(first.children).map((c) => c.tagName);
    expect(children.slice(0, 3)).toEqual(['H2', 'P', 'BUTTON']);
    expect(first.querySelector('h2')!.textContent).toContain('title0');
  });

  it('длинный текст переносится: break-words у title/definition, min-w-0 у li', async () => {
    await create(makeCards(1, 'n'));
    const li = el().querySelector('li')!;
    expect(li.className).toContain('min-w-0');
    expect(li.querySelector('h2')!.className).toContain('break-words');
    expect(li.querySelector('p')!.className).toContain('break-words');
  });

  describe('Show/Hide Notes', () => {
    it('type=button, aria-expanded и aria-controls на существующий блок заметок', async () => {
      await create(makeCards(2, 'my notes'));
      const toggle = el().querySelector<HTMLButtonElement>('button[aria-controls]')!;
      expect(toggle.type).toBe('button');
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      const panel = el().querySelector<HTMLElement>(`#${toggle.getAttribute('aria-controls')}`)!;
      expect(panel).not.toBeNull();
      expect(panel.hidden).toBe(true);

      toggle.click();
      await settle();
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(panel.hidden).toBe(false);
      expect(panel.textContent).toContain('my notes');
      expect(toggle.textContent).toContain('Hide Notes');
    });

    it('у карточки без notes кнопки нет', async () => {
      await create(makeCards(2));
      expect(el().querySelector('button[aria-controls]')).toBeNull();
    });
  });

  describe('кнопка Play', () => {
    const tooltip = () =>
      fixture.debugElement.query(By.directive(MatTooltip)).injector.get(MatTooltip);
    const menuOpen = () => document.querySelector('.mat-mdc-menu-panel') !== null;
    const press = (key: string) =>
      playButton().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

    it('меньше 10 карточек: aria-disabled без нативного disabled, тултип 1000/1000, видимой подсказки нет', async () => {
      await create(makeCards(9));
      expect(playButton().getAttribute('aria-disabled')).toBe('true');
      expect(playButton().disabled).toBe(false);
      expect(el().querySelector('#play-hint')).toBeNull();
      expect(tooltip().message).toBe('Add at least 10 cards to play');
      expect(tooltip().showDelay).toBe(1000);
      expect(tooltip().hideDelay).toBe(1000);
    });

    it('меньше 10 карточек: клик, Enter и Space меню не открывают', async () => {
      await create(makeCards(9));
      playButton().click();
      press('Enter');
      press(' ');
      await settle();
      expect(menuOpen()).toBe(false);
      expect(playButton().getAttribute('aria-expanded')).not.toBe('true');
    });

    it('меньше 10 карточек: кнопка фокусируема (тултип доступен с клавиатуры)', async () => {
      await create(makeCards(9));
      playButton().focus();
      expect(document.activeElement).toBe(playButton());
    });

    it('10 карточек: нет aria-disabled, сообщение тултипа пустое, клик открывает меню', async () => {
      await create(makeCards(10));
      expect(playButton().hasAttribute('aria-disabled')).toBe(false);
      expect(playButton().disabled).toBe(false);
      expect(tooltip().message).toBe('');
      expect(playButton().hasAttribute('aria-describedby')).toBe(false);
      playButton().click();
      await settle();
      expect(menuOpen()).toBe(true);
    });

    it('10 карточек: Enter на кнопке открывает меню', async () => {
      await create(makeCards(10));
      playButton().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      playButton().click(); // браузер превращает Enter на button в click
      await settle();
      expect(menuOpen()).toBe(true);
    });

    it('во время загрузки сообщение тултипа пустое', () => {
      fixture = TestBed.createComponent(Cards);
      fixture.detectChanges();
      expect(tooltip().message).toBe('');
      expect(playButton().hasAttribute('aria-describedby')).toBe(false);
      httpMock.expectOne(API).flush({});
    });

    it('при ошибке загрузки сообщение тултипа пустое', async () => {
      fixture = TestBed.createComponent(Cards);
      fixture.detectChanges();
      httpMock.expectOne(API).flush('err', { status: 500, statusText: 'Server Error' });
      await settle();
      expect(tooltip().message).toBe('');
      expect(playButton().hasAttribute('aria-describedby')).toBe(false);
    });

    it('тёмный текст на accent-500, hover на accent-400', async () => {
      await create(makeCards(10));
      expect(playButton().className).toContain('text-text-primary');
      expect(playButton().className).toContain('bg-accent-500');
      expect(playButton().className).toContain('not-aria-disabled:hover:bg-accent-400');
      expect(playButton().className).toContain('aria-disabled:opacity-50');
      expect(playButton().className).not.toContain('text-white');
    });
  });

  describe('live-статус', () => {
    it('1 card loaded / N cards loaded', async () => {
      await create(makeCards(1));
      expect(status()).toBe('1 card loaded');
    });

    it('N cards loaded; add/delete не меняют текст региона', async () => {
      await create(makeCards(3));
      expect(status()).toBe('3 cards loaded');
      TestBed.inject(CardsService).addCardToState('c1', 'new', {
        title: 'n',
        definition: 'd',
        notes: '',
      });
      await settle();
      expect(el().querySelectorAll('li')).toHaveLength(4);
      expect(status()).toBe('3 cards loaded');
      await deleteCard('k0');
      expect(status()).toBe('3 cards loaded');
    });
  });

  describe('фокус после удаления', () => {
    it('переходит на Edit следующей карточки', async () => {
      await create();
      edit('k1')!.focus();
      await deleteCard('k1');
      expect(edit('k1')).toBeNull();
      expect(document.activeElement).toBe(edit('k2'));
    });

    it('удалена последняя — на Edit предыдущей', async () => {
      await create();
      await deleteCard('k2');
      expect(document.activeElement).toBe(edit('k1'));
    });

    it('список опустел — на Add Card', async () => {
      await create(makeCards(1));
      await deleteCard('k0');
      expect(document.activeElement).toBe(addButton());
    });
  });

  it('Retry: type=button, фокус переходит на контейнер результата', async () => {
    fixture = TestBed.createComponent(Cards);
    component = fixture.componentInstance;
    fixture.detectChanges();
    httpMock.expectOne(API).flush({}, { status: 500, statusText: 'Server Error' });
    await settle();

    const retry = el().querySelector<HTMLButtonElement>('button[mat-flat-button]')!;
    expect(retry.type).toBe('button');
    retry.focus();
    retry.click();
    await settle();

    expect(el().querySelector('button[mat-flat-button]')).toBeNull();
    expect(document.activeElement).toBe(el().querySelector('div[tabindex="-1"]'));
    httpMock.expectOne(API).flush(makeCards(1));
  });

  it('удаление открывает alertdialog с aria-describedby, успех — через notify', async () => {
    await create();
    component.onDeleteCard('k0', 'title0');
    httpMock.expectOne(`${API}/k0`).flush({ success: true });
    const [dialog, config] = open.mock.calls[0];
    expect(dialog).toBe(ConfirmDialog);
    expect(config.role).toBe('alertdialog');
    expect(config.ariaDescribedBy).toBe('confirm-dialog-message');
    expect(success).toHaveBeenCalledWith('Card deleted successfully');
  });

  it('ошибка записи: notify.error (не исчезает сама)', async () => {
    await create();
    component.onDeleteCard('k0', 'title0');
    httpMock.expectOne(`${API}/k0`).flush({}, { status: 500, statusText: 'Server Error' });
    expect(error).toHaveBeenCalledWith('Failed to delete card');
  });

  it('DELETE не отменяется уходом со страницы: ответ после destroy убирает карточку и показывает успех', async () => {
    await create();
    component.onDeleteCard('k0', 'title0');
    const req = httpMock.expectOne(`${API}/k0`);
    fixture.destroy();
    expect(req.cancelled).toBe(false);
    req.flush({ success: true });
    expect(Object.keys(TestBed.inject(CardsService).cards())).not.toContain('k0');
    expect(success).toHaveBeenCalledWith('Card deleted successfully');
  });

  it('уход со страницы до подтверждения: DELETE не отправляется', async () => {
    await create();
    const closed = new Subject<boolean>();
    open.mockReturnValue({ afterClosed: () => closed });
    component.onDeleteCard('k0', 'title0');
    fixture.destroy();
    closed.next(true);
    httpMock.expectNone(`${API}/k0`);
  });

  it('после ошибки DELETE следующее удаление отправляет новый запрос', async () => {
    await create();
    component.onDeleteCard('k0', 'title0');
    httpMock.expectOne(`${API}/k0`).flush({}, { status: 500, statusText: 'Server Error' });
    await deleteCard('k1');
    expect(success).toHaveBeenCalledWith('Card deleted successfully');
  });

  it('иконка «плюс» в Add Card скрыта от скринридера', async () => {
    await create();
    expect(addButton().querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
  });

  describe('add/edit: запись выполняет диалог через data.save', () => {
    const dialogData = (): AddCardDialogData => open.mock.calls.at(-1)![1].data;
    const newCard = { title: 'N', definition: 'D', notes: '' };

    it('Add: диалог без card; save шлёт POST, кладёт карточку в стор и показывает успех', async () => {
      await create();
      component.onAddCard();
      expect(open.mock.calls.at(-1)![0]).toBe(AddCardDialog);
      expect(dialogData().card).toBeUndefined();
      dialogData().save(newCard).subscribe();
      const req = httpMock.expectOne(API);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(newCard);
      req.flush({ id: 'n1', ...newCard });
      expect(TestBed.inject(CardsService).cards()['n1']).toEqual(newCard);
      expect(success).toHaveBeenCalledWith('Card added successfully');
    });

    it('Add: ошибка POST — стор прежний, notify.error не вызывается', async () => {
      await create();
      component.onAddCard();
      dialogData()
        .save(newCard)
        .subscribe({ error: () => undefined });
      httpMock.expectOne(API).flush({}, { status: 500, statusText: 'Server Error' });
      expect(Object.keys(TestBed.inject(CardsService).cards())).toHaveLength(3);
      expect(error).not.toHaveBeenCalled();
      expect(success).not.toHaveBeenCalled();
    });

    it('Edit: диалог получает card; save шлёт PUT и обновляет стор', async () => {
      await create();
      const card = { title: 'title0', definition: 'def0', notes: '' };
      component.onEditCard('k0', card);
      expect(dialogData().card).toBe(card);
      const edited = { title: 'new', definition: 'def0', notes: 'x' };
      dialogData().save(edited).subscribe();
      const req = httpMock.expectOne(`${API}/k0`);
      expect(req.request.method).toBe('PUT');
      req.flush({ id: 'k0', ...edited });
      expect(TestBed.inject(CardsService).cards()['k0']).toEqual(edited);
      expect(success).toHaveBeenCalledWith('Card updated successfully');
    });

    it('Edit: ошибка PUT — стор прежний, notify.error не вызывается', async () => {
      await create();
      component.onEditCard('k0', { title: 'title0', definition: 'def0', notes: '' });
      dialogData()
        .save(newCard)
        .subscribe({ error: () => undefined });
      httpMock.expectOne(`${API}/k0`).flush({}, { status: 500, statusText: 'Server Error' });
      expect(TestBed.inject(CardsService).cards()['k0'].title).toBe('title0');
      expect(error).not.toHaveBeenCalled();
    });

    it('категория фиксируется на момент отправки: ответ после смены категории не меняет стор', async () => {
      await create();
      component.onAddCard();
      dialogData().save(newCard).subscribe();
      const req = httpMock.expectOne(API);
      // Пользователь ушёл в другую категорию, пока запрос летел.
      component.categoryId.set('c2');
      TestBed.inject(CardsService).loadCards('c2').subscribe();
      httpMock.expectOne('/api/cards/c2').flush({});
      req.flush({ id: 'n1', ...newCard });
      expect(TestBed.inject(CardsService).cards()['n1']).toBeUndefined();
    });
  });
});
