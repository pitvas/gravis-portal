import { ChatHarness, card } from '../../testing/assistant-chat-harness';

// Прокрутка списка. В jsdom нет вёрстки, поэтому размеры и scrollTop подменяются на самом элементе:
// тест видит, что и когда в scrollTop записал компонент.
describe('AssistantChat: прокрутка', () => {
  let h: ChatHarness;

  interface Metrics {
    top: number;
    height: number;
    client: number;
    // Что записал компонент (до ограничения высотой), и размер, зависящий от содержимого.
    writes: number[];
    measure?: () => number;
  }

  function stubList(): Metrics {
    const list = h.q('[role="region"]')!;
    const m: Metrics = { top: 0, height: 1000, client: 400, writes: [] };
    Object.defineProperty(list, 'scrollTop', {
      configurable: true,
      get: () => m.top,
      // Как в браузере: дальше низа прокрутить нельзя.
      set: (value: number) => {
        m.writes.push(value);
        m.top = Math.min(value, Math.max(0, (m.measure?.() ?? m.height) - m.client));
      },
    });
    Object.defineProperty(list, 'scrollHeight', {
      configurable: true,
      get: () => m.measure?.() ?? m.height,
    });
    Object.defineProperty(list, 'clientHeight', { configurable: true, get: () => m.client });
    return m;
  }

  // Пользователь прокрутил сам: scrollTop меняется, браузер шлёт scroll.
  function userScrollsTo(m: Metrics, top: number): void {
    m.top = top;
    h.q('[role="region"]')!.dispatchEvent(new Event('scroll'));
  }

  const jump = () => h.button('Jump to latest');

  beforeEach(async () => {
    h = await ChatHarness.create();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    h.destroy();
  });

  it('новое сообщение пользователя прокручивает вниз всегда, даже если список был прокручен вверх', async () => {
    const m = stubList();
    userScrollsTo(m, 0);
    await h.send('first');
    expect(m.top).toBe(600); // низ: 1000 − 400
  });

  it('рост ответа тянет вниз, пока пользователь у низа (в пределах 48 px)', async () => {
    const m = stubList();
    const request = await h.send('q');
    m.height = 1300;
    userScrollsTo(m, 1300 - 400 - 40); // 40 px от низа
    request.text('Hel');
    await h.waitFor(() => h.text().includes('Hel'), 'chunk');
    expect(m.top).toBe(900); // низ: 1300 − 400
    expect(jump()).toBeNull();
  });

  it('если пользователь прокрутил вверх, список не двигается, появляется «Jump to latest»', async () => {
    const m = stubList();
    const request = await h.send('q');
    userScrollsTo(m, 100);
    m.height = 1500;
    const writes = m.writes.length;
    request.text('Hello');
    await h.waitFor(() => h.text().includes('Hello'), 'chunk');
    expect(m.top).toBe(100);
    expect(m.writes.length).toBe(writes);
    expect(jump()).not.toBeNull();

    // клик ставит прокрутку вниз, кнопка уходит, фокус остаётся в списке
    jump()!.click();
    await h.waitFor(() => !jump(), 'button gone');
    expect(m.top).toBe(1100); // низ: 1500 − 400
    expect(document.activeElement).toBe(h.q('[role="region"]'));
    // дальше ответ снова тянет за собой
    m.height = 1800;
    request.text('!');
    await h.waitFor(() => h.text().includes('Hello!'), 'chunk');
    expect(m.top).toBe(1400);
  });

  it('прокрутка не smooth: записывается число в scrollTop, scrollTo не зовётся', async () => {
    const m = stubList();
    const scrollTo = vi.fn();
    h.q('[role="region"]')!.scrollTo = scrollTo;
    await h.send('q');
    expect(m.writes.length).toBeGreaterThan(0);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('появление черновика ставит верх его блока к верху области, а не низ ответа', async () => {
    const m = stubList();
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const top =
        this.id === 'assistant-draft-1' ? 500 : this.getAttribute('role') === 'region' ? 100 : 0;
      return { top, bottom: top, left: 0, right: 0, width: 0, height: 0, x: 0, y: top } as DOMRect;
    });
    // Черновик высокий: с ним содержимое длиннее, и верх блока до верха области дотянуть можно.
    m.measure = () => (h.q('#assistant-draft-1') ? 3000 : 1000);
    h.draft({ categoryId: '', newCategoryName: 'Fruit', cards: [card('apple')] }, 'Done');
    await h.send('make');
    await h.finished();
    // 600 (низ после отправки) + 400 (верх блока над верхом области: 500 − 100).
    expect(m.writes).toEqual([1000, 1000]);
    expect(m.top).toBe(1000);
    // Низ ответа был бы 2600; завершающий текст «Done» пришёл после черновика и список не двинул.
    expect(jump()).not.toBeNull();
  });

  describe('закрытая панель', () => {
    it('закрытая панель scrollTop не пишет и «Jump to latest» не показывает; открытие возвращает низ', async () => {
      const m = stubList();
      const request = await h.send('q');
      h.panel.close();
      await h.render();
      const writes = m.writes.length;
      // у закрытой панели ширины нет, размеры в ней мусорные
      m.height = 9000;
      m.client = 0;
      request.text('Hello');
      await h.waitFor(() => h.text().includes('Hello'), 'chunk');
      expect(m.writes.length).toBe(writes);
      expect(jump()).toBeNull();

      m.height = 1500;
      m.client = 400;
      h.panel.show();
      await h.render();
      expect(m.top).toBe(1100);
    });

    it('если пользователь читал историю, открытие возвращает прежнее положение', async () => {
      const m = stubList();
      const request = await h.send('q');
      userScrollsTo(m, 100);
      h.panel.close();
      await h.render();
      m.top = 0; // что бы ни сделал браузер со сжатой вёрсткой
      request.text('Hello');
      await h.waitFor(() => h.text().includes('Hello'), 'chunk');
      h.panel.show();
      await h.render();
      expect(m.top).toBe(100);
    });

    it('прокрутка закрытой панели не меняет запомненное положение', async () => {
      const m = stubList();
      await h.send('q');
      userScrollsTo(m, 100);
      h.panel.close();
      await h.render();
      userScrollsTo(m, 777); // событие из-за вёрстки закрытой панели
      h.panel.show();
      await h.render();
      expect(m.top).toBe(100);
    });
  });
});

// Высота списка меняется не только от ответа: поле растёт, появляется счётчик, раскрывается
// черновик. ResizeObserver в jsdom нет — подменяем и вызываем обратный вызов сами.
describe('AssistantChat: список держит низ при изменении размера', () => {
  let h: ChatHarness;
  let observers: FakeResizeObserver[];

  class FakeResizeObserver {
    observed: Element[] = [];
    disconnected = false;
    constructor(readonly callback: () => void) {
      observers.push(this);
    }
    observe(el: Element): void {
      this.observed.push(el);
    }
    unobserve = vi.fn();
    disconnect(): void {
      this.disconnected = true;
    }
  }

  const fire = async () => {
    observers.forEach((o) => o.callback());
    await h.render();
  };

  interface Metrics {
    top: number;
    height: number;
    client: number;
    writes: number[];
  }

  function stubList(): Metrics {
    const list = h.q('[role="region"]')!;
    const m: Metrics = { top: 0, height: 1000, client: 400, writes: [] };
    Object.defineProperty(list, 'scrollTop', {
      configurable: true,
      get: () => m.top,
      set: (value: number) => {
        m.writes.push(value);
        m.top = Math.min(value, Math.max(0, m.height - m.client));
      },
    });
    Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => m.height });
    Object.defineProperty(list, 'clientHeight', { configurable: true, get: () => m.client });
    return m;
  }

  function userScrollsTo(m: Metrics, top: number): void {
    m.top = top;
    h.q('[role="region"]')!.dispatchEvent(new Event('scroll'));
  }

  const jump = () => h.button('Jump to latest');

  beforeEach(async () => {
    observers = [];
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    h = await ChatHarness.create();
  });
  afterEach(() => h.destroy());

  it('следит за списком и его содержимым', () => {
    expect(observers.length).toBe(1);
    const list = h.q('[role="region"]')!;
    expect(observers[0].observed).toContain(list);
    expect(observers[0].observed.some((el) => el !== list && list.contains(el))).toBe(true);
  });

  it('у низа: поле выросло (список стал ниже) — низ удержан', async () => {
    await h.send('q');
    const m = stubList();
    userScrollsTo(m, 600);
    m.client = 300;
    await fire();
    expect(m.top).toBe(700);
    expect(jump()).toBeNull();
  });

  it('прокручено вверх: размер изменился — положение не трогаем, «Jump to latest» на месте', async () => {
    await h.send('q');
    const m = stubList();
    userScrollsTo(m, 100);
    const writes = m.writes.length;
    m.client = 300;
    await fire();
    expect(m.writes.length).toBe(writes);
    expect(m.top).toBe(100);
    expect(jump()).not.toBeNull();
  });

  it('закрытая панель размер не обрабатывает', async () => {
    await h.send('q');
    const m = stubList();
    userScrollsTo(m, 600);
    h.panel.close();
    await h.render();
    const writes = m.writes.length;
    m.client = 0;
    m.height = 1200;
    await fire();
    expect(m.writes.length).toBe(writes);
  });

  describe('черновик', () => {
    const many = {
      categoryId: '',
      newCategoryName: 'Big',
      cards: Array.from({ length: 12 }, (_, i) => card(`card${i + 1}`)),
    };

    async function draftAtBottom(): Promise<Metrics> {
      h.draft(many);
      await h.send('make');
      await h.finished();
      const m = stubList();
      userScrollsTo(m, 600);
      return m;
    }

    it('пользователь внутри черновика («Show all»): список вниз не тянем, показываем «Jump to latest»', async () => {
      const m = await draftAtBottom();
      h.button('Show all 12 cards')!.focus();
      const writes = m.writes.length;
      m.height = 1500;
      await fire();
      expect(m.writes.length).toBe(writes);
      expect(m.top).toBe(600);
      expect(jump()).not.toBeNull();
    });

    it('контрольный случай: фокус в поле — тот же рост размера удерживает низ', async () => {
      const m = await draftAtBottom();
      h.field.focus();
      m.height = 1500;
      await fire();
      expect(m.top).toBe(1100);
    });
  });

  it('при уничтожении чата наблюдатель отключается', () => {
    h.fixture.destroy();
    expect(observers.every((o) => o.disconnected)).toBe(true);
  });
});
