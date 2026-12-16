import { Component, Type, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AssistantPanelState } from '../../services/assistant-panel';
import { AssistantChat } from '../assistant-chat/assistant-chat';
import { ASSISTANT_CHAT_LOADER, AssistantContent } from './assistant-chat-loader';
import { ASSISTANT_PANEL_ID, AssistantPanel } from './assistant-panel';

// Содержимое-заглушка: оболочке важен только интерфейс AssistantContent.
@Component({ selector: 'app-stub-content', template: '' })
class StubContent implements AssistantContent {
  static last: StubContent;
  readonly canStartNewChat = signal(false);
  readonly startNewChat = vi.fn();
  readonly focusInputFromHeading = vi.fn();
  heading: HTMLElement | null = null;

  constructor() {
    StubContent.last = this;
  }

  setPanelHeading(heading: HTMLElement): void {
    this.heading = heading;
  }
}

interface Deferred {
  promise: Promise<Type<AssistantContent>>;
  resolve: (t: Type<AssistantContent>) => void;
  reject: (e: unknown) => void;
}

function deferred(): Deferred {
  let resolve!: Deferred['resolve'];
  let reject!: Deferred['reject'];
  const promise = new Promise<Type<AssistantContent>>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('AssistantPanel (оболочка)', () => {
  let fixture: ComponentFixture<AssistantPanel>;
  let state: AssistantPanelState;
  let loader: ReturnType<typeof vi.fn<() => Promise<Type<AssistantContent>>>>;
  let closed: number;

  const el = () => fixture.nativeElement as HTMLElement;
  const aside = () => el().querySelector('aside') as HTMLElement;
  const heading = () => el().querySelector('h2') as HTMLElement;
  const closeButton = () =>
    el().querySelector('button[aria-label="Close assistant"]') as HTMLElement;
  const backdrop = () => el().querySelector('.bg-black\\/40');
  const flush = async () => {
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
  };

  function create(overlay = false): void {
    TestBed.configureTestingModule({
      providers: [AssistantPanelState, { provide: ASSISTANT_CHAT_LOADER, useValue: loader }],
    });
    state = TestBed.inject(AssistantPanelState);
    fixture = TestBed.createComponent(AssistantPanel);
    fixture.componentRef.setInput('overlay', overlay);
    closed = 0;
    fixture.componentInstance.closed.subscribe(() => closed++);
    document.body.appendChild(el());
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    });
    loader = vi.fn(() => Promise.resolve(AssistantChat));
  });

  afterEach(() => {
    el()?.remove();
    vi.useRealTimers();
  });

  describe('оболочка', () => {
    it('в DOM до открытия: id для aria-controls, role="dialog", имя «Assistant», h2', () => {
      create();
      expect(aside().id).toBe(ASSISTANT_PANEL_ID);
      expect(aside().getAttribute('role')).toBe('dialog');
      expect(aside().getAttribute('aria-label')).toBe('Assistant');
      expect(heading().textContent!.trim()).toBe('Assistant');
      expect(heading().getAttribute('tabindex')).toBe('-1');
      expect(closeButton()).not.toBeNull();
    });

    it('закрыта: без класса открытия (visibility: hidden в scss), чанк не запрашивался', async () => {
      create();
      await flush();
      expect(aside().classList).not.toContain('panel-open');
      expect(loader).not.toHaveBeenCalled();
      expect(el().querySelector('app-assistant-chat')).toBeNull();
    });

    it('aria-modal: «false» в режиме сдвига, «true» поверх', () => {
      create(false);
      expect(aside().getAttribute('aria-modal')).toBe('false');
      fixture.componentRef.setInput('overlay', true);
      fixture.detectChanges();
      expect(aside().getAttribute('aria-modal')).toBe('true');
    });

    it('открытие ставит класс и фокус на заголовок, пока чат не загружен', async () => {
      loader.mockReturnValue(new Promise(() => undefined));
      create();
      state.show();
      fixture.detectChanges();
      await flush();
      expect(aside().classList).toContain('panel-open');
      expect(document.activeElement).toBe(heading());
    });

    it('кнопка закрытия просит закрыть, состояние не меняет сама', () => {
      create();
      state.show();
      fixture.detectChanges();
      closeButton().click();
      expect(closed).toBe(1);
      expect(state.open()).toBe(true);
    });
  });

  describe('режим «поверх»', () => {
    it('затемнение есть только поверх и только при открытой панели; клик по нему закрывает', () => {
      create(true);
      expect(backdrop()).toBeNull();
      state.show();
      fixture.detectChanges();
      expect(backdrop()).not.toBeNull();
      (backdrop() as HTMLElement).click();
      expect(closed).toBe(1);
    });

    it('в режиме сдвига затемнения нет', () => {
      create(false);
      state.show();
      fixture.detectChanges();
      expect(backdrop()).toBeNull();
    });

    it('Esc закрывает, пока панель открыта, даже если фокус вне её', () => {
      create(true);
      state.show();
      fixture.detectChanges();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(closed).toBe(1);
    });

    it('закрытую панель Esc не трогает', () => {
      create(true);
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(closed).toBe(0);
    });
  });

  describe('режим сдвига', () => {
    it('Esc закрывает, только когда фокус внутри панели', () => {
      create(false);
      state.show();
      fixture.detectChanges();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(closed).toBe(0);
      heading().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(closed).toBe(1);
    });

    it('Esc, уже обработанный вложенным слоем (defaultPrevented), панель не закрывает', () => {
      create(false);
      state.show();
      fixture.detectChanges();
      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      event.preventDefault();
      heading().dispatchEvent(event);
      expect(closed).toBe(0);
    });
  });

  describe('загрузка чанка', () => {
    it('грузится при первом открытии, один раз', async () => {
      create();
      state.show();
      fixture.detectChanges();
      await flush();
      expect(loader).toHaveBeenCalledTimes(1);
      expect(el().querySelector('app-assistant-chat')).not.toBeNull();

      state.close();
      fixture.detectChanges();
      state.show();
      fixture.detectChanges();
      await flush();
      expect(loader).toHaveBeenCalledTimes(1);
    });

    it('спиннер «Loading assistant…» появляется через 200 мс, не раньше', async () => {
      const d = deferred();
      loader.mockReturnValue(d.promise);
      create();
      state.show();
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(199);
      fixture.detectChanges();
      expect(el().textContent).not.toContain('Loading assistant…');

      await vi.advanceTimersByTimeAsync(1);
      fixture.detectChanges();
      expect(el().textContent).toContain('Loading assistant…');
      expect(el().querySelector('mat-spinner')!.getAttribute('aria-hidden')).toBe('true');
    });

    it('быстрая загрузка спиннера не показывает', async () => {
      create();
      state.show();
      fixture.detectChanges();
      await flush();
      await vi.advanceTimersByTimeAsync(500);
      fixture.detectChanges();
      expect(el().textContent).not.toContain('Loading assistant…');
      expect(el().querySelector('mat-spinner')).toBeNull();
    });

    it('после загрузки спиннер уходит, показано приветствие чата', async () => {
      const d = deferred();
      loader.mockReturnValue(d.promise);
      create();
      state.show();
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(300);
      fixture.detectChanges();
      d.resolve(AssistantChat);
      await flush();
      expect(el().textContent).not.toContain('Loading assistant…');
      expect(el().querySelector('h3')!.textContent).toContain('How can I help?');
    });

    it('ошибка: текст и «Retry», роль alert, шапка панели доступна', async () => {
      loader.mockRejectedValue(new Error('chunk'));
      create();
      state.show();
      fixture.detectChanges();
      await flush();
      const alert = el().querySelector('[role="alert"]')!;
      expect(alert.textContent).toContain(
        "Couldn't load the assistant. Check your connection and try again.",
      );
      expect([...alert.querySelectorAll('button')].map((b) => b.textContent!.trim())).toEqual([
        'Retry',
      ]);
      expect(heading()).not.toBeNull();
      expect(closeButton()).not.toBeNull();
    });

    it('Retry повторяет import(), при успехе показывает чат, фокус с заголовка уходит в поле', async () => {
      loader.mockRejectedValueOnce(new Error('chunk'));
      create();
      state.show();
      fixture.detectChanges();
      await flush();
      (el().querySelector('[role="alert"] button') as HTMLButtonElement).click();
      await flush();
      expect(loader).toHaveBeenCalledTimes(2);
      expect(el().querySelector('[role="alert"]')).toBeNull();
      expect(el().querySelector('app-assistant-chat')).not.toBeNull();
      // Фокус был на заголовке, когда чат загрузился: дальше он идёт в поле ввода.
      expect(document.activeElement).toBe(el().querySelector('textarea'));
    });

    it('повторный Retry после второй ошибки снова работает', async () => {
      loader.mockRejectedValue(new Error('chunk'));
      create();
      state.show();
      fixture.detectChanges();
      await flush();
      (el().querySelector('[role="alert"] button') as HTMLButtonElement).click();
      await flush();
      (el().querySelector('[role="alert"] button') as HTMLButtonElement).click();
      await flush();
      expect(loader).toHaveBeenCalledTimes(3);
    });

    it('чат живёт при закрытой панели: тот же узел до и после закрытия', async () => {
      create();
      state.show();
      fixture.detectChanges();
      await flush();
      const chat = el().querySelector('app-assistant-chat');
      expect(chat).not.toBeNull();
      state.close();
      fixture.detectChanges();
      await flush();
      expect(el().querySelector('app-assistant-chat')).toBe(chat);
      state.show();
      fixture.detectChanges();
      await flush();
      expect(el().querySelector('app-assistant-chat')).toBe(chat);
    });

    it('уничтожение панели не роняет незавершённую загрузку', async () => {
      const d = deferred();
      loader.mockReturnValue(d.promise);
      create();
      state.show();
      fixture.detectChanges();
      fixture.destroy();
      d.resolve(AssistantChat);
      await vi.advanceTimersByTimeAsync(300);
      expect(true).toBe(true);
    });
  });

  describe('содержимое и «New chat»', () => {
    const newChat = () =>
      [...el().querySelectorAll('header button')].find(
        (b) => b.textContent!.trim() === 'New chat',
      ) as HTMLButtonElement | undefined;

    beforeEach(() => {
      loader.mockResolvedValue(StubContent);
    });

    it('пока чанк не загружен, кнопки «New chat» нет', async () => {
      loader.mockReturnValue(new Promise(() => undefined));
      create();
      state.show();
      fixture.detectChanges();
      await flush();
      expect(newChat()).toBeUndefined();
    });

    it('после загрузки кнопка есть; в пустом чате aria-disabled (остаётся в Tab) и не вызывает чат', async () => {
      create();
      state.show();
      fixture.detectChanges();
      await flush();
      expect(newChat()).toBeDefined();
      expect(newChat()!.getAttribute('aria-disabled')).toBe('true');
      expect(newChat()!.hasAttribute('disabled')).toBe(false);
      newChat()!.click();
      expect(StubContent.last.startNewChat).not.toHaveBeenCalled();

      StubContent.last.canStartNewChat.set(true);
      fixture.detectChanges();
      expect(newChat()!.getAttribute('aria-disabled')).toBeNull();
      newChat()!.click();
      expect(StubContent.last.startNewChat).toHaveBeenCalledTimes(1);
    });

    it('порядок Tab в шапке: заголовок → New chat → закрытие', async () => {
      create();
      state.show();
      fixture.detectChanges();
      await flush();
      const order = [...el().querySelectorAll('header h2, header button')].map(
        (node) => node.getAttribute('aria-label') ?? node.textContent!.trim(),
      );
      expect(order).toEqual(['Assistant', 'New chat', 'Close assistant']);
    });

    it('чат получает заголовок панели и просит перенести на поле фокус: при первом открытии', async () => {
      create();
      state.show();
      fixture.detectChanges();
      await flush();
      expect(StubContent.last.heading).toBe(heading());
      expect(StubContent.last.focusInputFromHeading).toHaveBeenCalledTimes(1);
    });

    it('и при каждом повторном: сначала фокус на заголовке, потом просьба чату', async () => {
      create();
      state.show();
      fixture.detectChanges();
      await flush();
      const chat = StubContent.last;
      chat.focusInputFromHeading.mockClear();
      chat.focusInputFromHeading.mockImplementation(() => {
        expect(document.activeElement).toBe(heading());
      });
      state.close();
      fixture.detectChanges();
      await flush();
      expect(chat.focusInputFromHeading).not.toHaveBeenCalled();
      state.show();
      fixture.detectChanges();
      await flush();
      expect(chat.focusInputFromHeading).toHaveBeenCalledTimes(1);
    });

    it('панель закрыли до конца загрузки: фокус на поле не просим', async () => {
      const d = deferred();
      loader.mockReturnValue(d.promise);
      create();
      state.show();
      fixture.detectChanges();
      await flush();
      state.close();
      fixture.detectChanges();
      d.resolve(StubContent);
      await flush();
      expect(StubContent.last.focusInputFromHeading).not.toHaveBeenCalled();
    });

    it('режим «поверх» попадает в состояние панели — его читает чат', () => {
      create(true);
      expect(state.overlay()).toBe(true);
      fixture.componentRef.setInput('overlay', false);
      fixture.detectChanges();
      expect(state.overlay()).toBe(false);
    });
  });
});
