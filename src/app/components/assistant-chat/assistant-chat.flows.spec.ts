import { ChatHarness, card } from '../../testing/assistant-chat-harness';

// Сбои, предел сообщений, новый чат, объявления и фокус после действий черновика: сквозные тесты на
// поддельном сервере через настоящие хранилище и компоненты.
describe('AssistantChat: сбои и предел', () => {
  let h: ChatHarness;

  beforeEach(async () => {
    h = await ChatHarness.create();
  });
  afterEach(() => h.destroy());

  const alerts = () => h.qa('ol [role="alert"]');
  const retryButtons = () => h.qa('button').filter((b) => h.text(b) === 'Retry');

  it('ошибка ответа: текст, role="alert", «Retry»; повтор уходит заново, фокус — в поле', async () => {
    h.server.respond({ network: true }, (r) => r.reply('Fine now'));
    h.submit('q');
    await h.waitFor(() => retryButtons().length === 1, 'Retry');
    expect(alerts().length).toBe(1);
    expect(h.text(alerts()[0])).toContain("Couldn't get a reply.");
    expect(h.text(h.action)).toBe('Send');

    retryButtons()[0].focus();
    retryButtons()[0].click();
    await h.waitFor(() => h.text(h.q('ol')!).includes('Fine now'), 'retried reply');
    expect(h.q('ol [role="alert"]')).toBeNull();
    expect(document.activeElement).toBe(h.field);
    // тот же вопрос, а не новое сообщение
    expect(h.qa('ol > li').length).toBe(1);
  });

  it('у прежнего хода с ошибкой текст остаётся, а «Retry» нет', async () => {
    h.server.respond({ network: true }, (r) => r.reply('second reply'));
    h.submit('first');
    await h.waitFor(() => retryButtons().length === 1, 'Retry');
    h.submit('second');
    await h.waitFor(() => h.text(h.q('ol')!).includes('second reply'), 'second reply');
    expect(h.text(h.qa('ol > li')[0])).toContain("Couldn't get a reply.");
    expect(retryButtons().length).toBe(0);
  });

  it('дневной лимит: текст со сроком, без «Retry», поле остаётся рабочим', async () => {
    h.server.respond({
      status: 429,
      body: { code: 'ASSISTANT_DAILY_LIMIT' },
      headers: { 'Retry-After': '18000' },
    });
    h.submit('q');
    await h.waitFor(() => alerts().length === 1, 'limit alert');
    expect(h.text(alerts()[0])).toBe('Daily message limit reached. Try again in 5 h.');
    expect(retryButtons().length).toBe(0);
    expect(h.qa('ol button').length).toBe(0);
    expect(h.field.disabled).toBe(false);
    h.type('again');
    expect(h.action.getAttribute('aria-disabled')).toBeNull();
    // сообщение без ответа в предел не входит
    expect(h.store.remaining()).toBe(30);
  });

  it('срок лимита без заголовка — «Try again tomorrow.»', async () => {
    h.server.respond({ status: 429, body: { code: 'ASSISTANT_DAILY_LIMIT' } });
    h.submit('q');
    await h.waitFor(() => alerts().length === 1, 'limit alert');
    expect(h.text(alerts()[0])).toBe('Daily message limit reached. Try again tomorrow.');
  });

  it('лимит демо: свой текст без срока, без «Retry», поле рабочее, в предел не входит', async () => {
    h.server.respond({ status: 429, body: { code: 'ASSISTANT_DEMO_LIMIT' } });
    h.submit('q');
    await h.waitFor(() => alerts().length === 1, 'demo limit alert');
    expect(h.text(alerts()[0])).toBe(
      'The assistant has reached its demo limit. Create an account to keep chatting.',
    );
    expect(h.text(alerts()[0])).not.toContain('Try again');
    expect(retryButtons().length).toBe(0);
    expect(h.qa('ol button').length).toBe(0);
    expect(h.field.disabled).toBe(false);
    expect(h.store.remaining()).toBe(30);
  });

  it('лимит демо: новое сообщение повторяет ту же ошибку', async () => {
    h.server.respond({ status: 429, body: { code: 'ASSISTANT_DEMO_LIMIT' } });
    h.submit('first');
    await h.waitFor(() => alerts().length === 1, 'first alert');
    h.server.respond({ status: 429, body: { code: 'ASSISTANT_DEMO_LIMIT' } });
    h.submit('second');
    await h.waitFor(() => alerts().length === 2, 'second alert');
    expect(h.text(alerts()[1])).toBe(h.text(alerts()[0]));
  });

  it('недоступность: свой текст, без «Retry»', async () => {
    h.server.respond({ status: 503, body: { code: 'ASSISTANT_UNAVAILABLE' } });
    h.submit('q');
    await h.waitFor(() => alerts().length === 1, 'unavailable alert');
    expect(h.text(alerts()[0])).toBe(
      'The assistant is unavailable right now. Try again later. The rest of Gravis works as usual.',
    );
    expect(retryButtons().length).toBe(0);
  });

  it("413: блок предела вместо поля, а в стенограмме нет «Couldn't get a reply.»", async () => {
    h.server.respond({ status: 413, body: { code: 'ASSISTANT_CHAT_TOO_LONG' } });
    h.field.focus();
    h.submit('q');
    await h.waitFor(() => !h.q('textarea'), 'limit block');
    expect(h.text(h.q('ol')!)).not.toContain("Couldn't get a reply.");
    expect(h.q('ol [role="alert"]')).toBeNull();
    expect(h.el.textContent).toContain(
      'This chat has reached its message limit. Start a new chat to continue.',
    );
    const newChat = h.button('New chat')!;
    expect(document.activeElement).toBe(newChat);
    newChat.click();
    await h.waitFor(() => !!h.q('textarea'), 'field is back');
    expect(h.q('h3')!.textContent).toContain('How can I help?');
    expect(document.activeElement).toBe(h.field);
  });

  it('30 сообщений: остаток с 5, пока идёт последний ответ — Stop, затем блок вместо поля и фокус на «New chat»', async () => {
    for (let i = 1; i <= 29; i++) {
      await h.ask(`m${i}`, 'ok');
      if (i === 24) expect(h.el.textContent).not.toContain('messages left');
      if (i === 25) expect(h.text()).toContain('5 messages left in this chat');
    }
    expect(h.el.textContent).toContain('1 message left in this chat');

    const last = await h.send('m30');
    // ответ ещё идёт: блока предела нет, доступна Stop
    expect(h.text(h.action)).toBe('Stop');
    expect(h.q('textarea')).not.toBeNull();
    last.reply('ok');
    await h.waitFor(() => !h.q('textarea'), 'limit block');

    expect(h.q('[role="alert"]:not(ol *)')).toBeNull();
    const block = h.button('New chat')!.parentElement!.parentElement!;
    expect(h.text(block)).toContain(
      'This chat has reached its message limit. Start a new chat to continue.',
    );
    expect(block.textContent).toContain(
      "Messages and related cards are sent to Anthropic's Claude.",
    );
    const newChat = h.button('New chat')!;
    expect(document.activeElement).toBe(newChat);
    const describedBy = document.getElementById(newChat.getAttribute('aria-describedby')!)!;
    expect(h.text(describedBy)).toContain('This chat has reached its message limit.');
    expect(block.hasAttribute('role')).toBe(false);
  });

  it('предел наступил, пока фокус не в нижней зоне: фокус не крадём', async () => {
    h.server.respond({ status: 413, body: { code: 'ASSISTANT_CHAT_TOO_LONG' } });
    h.submit('q');
    await h.render();
    (h.q('[role="region"]') as HTMLElement).focus();
    await h.waitFor(() => !h.q('textarea'), 'limit block');
    expect(document.activeElement).toBe(h.q('[role="region"]'));
  });
});

describe('AssistantChat: новый чат', () => {
  let h: ChatHarness;
  const welcome = () => h.text().includes('How can I help?');
  const fruits = { categoryId: '', newCategoryName: 'Fruit', cards: [card('apple'), card('pear')] };

  beforeEach(async () => {
    h = await ChatHarness.create();
  });
  afterEach(() => h.destroy());

  const dialog = () => document.querySelector<HTMLElement>('mat-dialog-container');

  it('canStartNewChat: в пустом чате нельзя, после сообщения можно', async () => {
    expect(h.chat.canStartNewChat()).toBe(false);
    await h.ask('q', 'a');
    expect(h.chat.canStartNewChat()).toBe(true);
  });

  it('без черновика очищает сразу: приветствие, «New chat started», фокус в поле', async () => {
    await h.ask('q', 'a');
    h.chat.startNewChat();
    await h.waitFor(welcome, 'welcome');
    expect(dialog()).toBeNull();
    expect(h.announcement).toBe('New chat started');
    expect(document.activeElement).toBe(h.field);
    expect(h.qa('ol').length).toBe(0);
  });

  it('во время ответа останавливает его и очищает', async () => {
    const request = await h.send('q');
    request.text('Part');
    await h.waitFor(() => h.text(h.q('ol')!).includes('Part'), 'chunk');
    h.chat.startNewChat();
    await h.waitFor(welcome, 'welcome');
    expect(request.aborted).toBe(true);
    expect(h.text(h.action)).toBe('Send');
  });

  it('с несохранённым черновиком: окно подтверждения, отказ ничего не меняет и возвращает фокус', async () => {
    h.draft(fruits);
    await h.send('make');
    await h.finished();
    const trigger = document.createElement('button');
    trigger.textContent = 'New chat (header)';
    document.body.appendChild(trigger);
    trigger.focus();

    h.chat.startNewChat();
    await h.waitFor(() => !!dialog(), 'dialog');
    expect(h.text(dialog()!.querySelector('h2')!)).toBe('Start a new chat?');
    expect(h.text(dialog()!)).toContain("The draft isn't saved and will be lost.");
    expect(dialog()!.getAttribute('role')).toBe('alertdialog');
    const labels = [...dialog()!.querySelectorAll('button')].map((b) => h.text(b));
    expect(labels).toEqual(['Cancel', 'New chat']);
    expect(dialog()!.querySelector('.confirm-delete')).toBeNull();

    h.button('Cancel', dialog()!)!.click();
    await h.waitFor(() => !dialog(), 'dialog closed');
    expect(h.qa('app-assistant-draft-card li').length).toBe(2);
    expect(h.store.isEmpty()).toBe(false);
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it('согласие очищает чат, фокус — в поле', async () => {
    h.draft(fruits);
    await h.send('make');
    await h.finished();
    h.chat.startNewChat();
    await h.waitFor(() => !!dialog(), 'dialog');
    h.button('New chat', dialog()!)!.click();
    await h.waitFor(welcome, 'welcome');
    expect(h.store.isEmpty()).toBe(true);
    expect(h.announcement).toBe('New chat started');
    expect(document.activeElement).toBe(h.field);
  });

  it('отменённый черновик больше не мешает: окна нет', async () => {
    h.draft(fruits);
    await h.send('make');
    await h.finished();
    h.button('Cancel')!.click();
    await h.render();
    h.chat.startNewChat();
    await h.render();
    expect(dialog()).toBeNull();
    expect(h.store.isEmpty()).toBe(true);
  });
});

describe('AssistantChat: объявления', () => {
  let h: ChatHarness;
  const fruits = { categoryId: '', newCategoryName: 'Fruit', cards: [card('apple'), card('pear')] };

  afterEach(() => h.destroy());

  it('панель открыта: отправка, черновик сразу, затем текст ответа; метки нового нет', async () => {
    h = await ChatHarness.create();
    const spy = vi.spyOn(h.panel, 'announce');
    h.draft(fruits, 'All set');
    await h.send('make');
    await h.finished();
    expect(spy.mock.calls.map((c) => c[0])).toEqual([
      'Assistant is replying',
      'Draft ready: 2 cards for new category "Fruit"',
      'Assistant replied: All set',
    ]);
    expect(h.panel.unread()).toBe(false);
  });

  it('ход с одним черновиком (завершающий запрос упал): конец ответа ничего не добавляет', async () => {
    h = await ChatHarness.create();
    const spy = vi.spyOn(h.panel, 'announce');
    h.server.respond(
      (r) => r.toolCall('p1', 'propose_cards', fruits).finish(),
      (r) => r.runError(),
    );
    await h.send('make');
    await h.finished();
    expect(spy.mock.calls.map((c) => c[0])).toEqual([
      'Assistant is replying',
      'Draft ready: 2 cards for new category "Fruit"',
    ]);
    expect(h.q('app-assistant-draft-card li')).not.toBeNull();
  });

  it('панель закрыта: короткие тексты и метка нового', async () => {
    h = await ChatHarness.create({ open: false });
    const spy = vi.spyOn(h.panel, 'announce');
    h.draft(fruits, 'All set');
    await h.send('make');
    await h.finished();
    expect(spy.mock.calls.map((c) => c[0])).toEqual([
      'Assistant is replying',
      'Draft ready. Open the assistant to review it.',
      'Assistant replied. Open the assistant to read it.',
    ]);
    expect(h.panel.unread()).toBe(true);
  });

  it('панель закрыта, ответ с текстом: «Assistant replied. Open the assistant to read it.»', async () => {
    h = await ChatHarness.create({ open: false });
    await h.ask('q', 'secret text');
    expect(h.announcement).toBe('Assistant replied. Open the assistant to read it.');
    expect(h.announcement).not.toContain('secret');
    expect(h.panel.unread()).toBe(true);
  });

  it('ошибка при закрытой панели: метка, но не объявление (текст читает role="alert")', async () => {
    h = await ChatHarness.create({ open: false });
    const spy = vi.spyOn(h.panel, 'announce');
    h.server.respond({ network: true });
    h.submit('q');
    await h.waitFor(() => h.panel.unread(), 'unread mark');
    expect(spy.mock.calls.map((c) => c[0])).toEqual(['Assistant is replying']);
  });

  it('открытая панель: ошибка не ставит метку', async () => {
    h = await ChatHarness.create();
    h.server.respond({ network: true });
    h.submit('q');
    await h.waitFor(() => !!h.q('ol [role="alert"]'), 'alert');
    expect(h.panel.unread()).toBe(false);
  });
});

describe('AssistantChat: фокус и итоги черновика', () => {
  let h: ChatHarness;
  const apples = {
    categoryId: '',
    newCategoryName: 'Fruit',
    cards: [card('apple', 'red'), card('pear', 'green')],
  };
  const many = (n: number) => ({
    categoryId: '',
    newCategoryName: 'Big',
    cards: Array.from({ length: n }, (_, i) => card(`card${i + 1}`)),
  });
  const rows = () => h.qa('app-assistant-draft-card li');
  const removes = () => h.qa<HTMLButtonElement>('app-assistant-draft-card li button');
  const create = () => h.button('Create')!;

  beforeEach(async () => {
    h = await ChatHarness.create();
  });
  afterEach(() => h.destroy());

  async function showDraft(args: object): Promise<void> {
    h.draft(args);
    await h.send('make');
    await h.finished();
  }

  it('Cancel: «Draft cancelled» забирает фокус с кнопки', async () => {
    await showDraft(apples);
    h.button('Cancel')!.focus();
    h.button('Cancel')!.click();
    await h.waitFor(() => !!h.q('[id^="assistant-draft-result-"]'), 'result');
    const result = h.q('[id^="assistant-draft-result-"]')!;
    expect(h.text(result)).toBe('Draft cancelled');
    expect(document.activeElement).toBe(result);
  });

  it('итог не крадёт фокус, если пользователь печатает в поле', async () => {
    await showDraft(apples);
    h.field.focus();
    h.button('Cancel')!.click();
    await h.waitFor(() => !!h.q('[id^="assistant-draft-result-"]'), 'result');
    expect(document.activeElement).toBe(h.field);
  });

  it('новый черновик, пока фокус в прежнем: фокус на его заголовке, прежний — «Replaced…»', async () => {
    await showDraft(apples);
    // второй запрос хода остаётся открытым, чтобы тест успел увести фокус; после вызова
    // инструмента модель получит третий запрос и ответит текстом
    h.server.respond(undefined, (r) => r.reply('ok'));
    const request = await h.send('another');
    create().focus();
    request.toolCall('p2', 'propose_cards', { ...apples, newCategoryName: 'Veg' }).finish();
    await h.waitFor(() => h.qa('app-assistant-draft-card').length === 2, 'second draft');
    await h.finished();
    const cards = h.qa('app-assistant-draft-card');
    expect(h.text(cards[0])).toBe('Replaced by a newer draft');
    const title = h.q('#assistant-draft-title-2')!;
    expect(h.text(title)).toBe('2 cards for new category "Veg"');
    expect(document.activeElement).toBe(title);
  });

  it('новый черновик, пока фокус в поле: фокус остаётся в поле', async () => {
    await showDraft(apples);
    h.server.respond(undefined, (r) => r.reply('ok'));
    const request = await h.send('another');
    h.field.focus();
    request.toolCall('p2', 'propose_cards', apples).finish();
    await h.waitFor(() => h.qa('app-assistant-draft-card').length === 2, 'second draft');
    await h.finished();
    expect(document.activeElement).toBe(h.field);
  });

  it('30 карточек: видны 10, «Show all 30 cards», фокус на первой новой строке; «Show fewer» остаётся на кнопке', async () => {
    await showDraft(many(30));
    expect(rows().length).toBe(10);
    const toggle = h.button('Show all 30 cards')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)).not.toBeNull();

    toggle.focus();
    toggle.click();
    await h.waitFor(() => rows().length === 30, 'expanded');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(h.text(toggle)).toBe('Show fewer');
    expect(document.activeElement).toBe(removes()[10]);
    expect(removes()[10].getAttribute('aria-label')).toBe('Remove card card11');

    toggle.focus();
    toggle.click();
    await h.waitFor(() => rows().length === 10, 'collapsed');
    expect(document.activeElement).toBe(toggle);
  });

  it('убранные карточки уменьшают число в кнопке раскрытия; при ≤ 10 кнопка исчезает', async () => {
    await showDraft(many(12));
    expect(h.button('Show all 12 cards')).not.toBeNull();
    removes()[0].click();
    await h.waitFor(() => !!h.button('Show all 11 cards'), 'count in button');
    removes()[0].click();
    await h.waitFor(() => !h.button('Show all 10 cards'), 'button gone');
    expect(h.qa('button').some((b) => h.text(b).startsWith('Show'))).toBe(false);
    expect(rows().length).toBe(10);
  });

  it('DEMO_FULL при сохранении: свой текст в блоке ошибки, черновик цел, «Retry» остаётся', async () => {
    await showDraft(apples);
    const primary = create();
    primary.click();
    await h.render();
    h.http
      .expectOne('/api/categories/with-cards')
      .flush({ code: 'DEMO_FULL' }, { status: 403, statusText: 'x' });
    await h.waitFor(() => h.text(primary) === 'Retry', 'Retry label');
    const alert = h.q('app-assistant-draft-card [role="alert"]')!;
    expect(h.text(alert)).toContain('This demo is full. Create an account to add more.');
    expect(h.text(alert)).not.toContain("Couldn't create the cards");
    expect(rows().length).toBe(2);
    expect(removes()[0].getAttribute('aria-disabled')).toBeNull();
    expect(h.button('Cancel')!.getAttribute('aria-disabled')).toBeNull();
  });

  it('после DEMO_FULL другая ошибка снова показывает обычный текст', async () => {
    await showDraft(apples);
    const primary = create();
    primary.click();
    await h.render();
    h.http
      .expectOne('/api/categories/with-cards')
      .flush({ code: 'DEMO_FULL' }, { status: 403, statusText: 'x' });
    await h.waitFor(() => h.text(primary) === 'Retry', 'Retry label');
    primary.click();
    await h.render();
    h.http.expectOne('/api/categories/with-cards').flush({}, { status: 500, statusText: 'x' });
    await h.waitFor(
      () => h.text(h.q('app-assistant-draft-card [role="alert"]')!).includes("Couldn't create"),
      'default text',
    );
  });

  it('ошибка сохранения: черновик остаётся, Create → Retry (тот же элемент и фокус), повтор проходит', async () => {
    await showDraft(apples);
    const primary = create();
    primary.focus();
    primary.click();
    await h.render();
    h.http.expectOne('/api/categories/with-cards').flush({}, { status: 500, statusText: 'x' });
    await h.waitFor(() => h.text(primary) === 'Retry', 'Retry label');
    expect(h.text(h.q('app-assistant-draft-card [role="alert"]')!)).toContain(
      "Couldn't create the cards. Nothing was saved.",
    );
    expect(primary.getAttribute('aria-label')).toBe('Retry creating 2 cards');
    expect(document.activeElement).toBe(primary);
    expect(rows().length).toBe(2);
    expect(removes()[0].getAttribute('aria-disabled')).toBeNull();

    primary.click();
    await h.render();
    h.http.expectOne('/api/categories/with-cards').flush({
      category: { id: 'k2', name: 'Fruit' },
      items: [{}, {}],
    });
    await h.waitFor(() => !!h.q('[id^="assistant-draft-result-"]'), 'result');
    expect(h.text(h.q('[id^="assistant-draft-result-"]')!)).toContain('2 cards added to Fruit');
  });
});

describe('AssistantChat: категории больше нет', () => {
  let h: ChatHarness;
  afterEach(() => h.destroy());

  it('404 при сохранении: черновик закрыт текстом из спеки без role="alert", фокус на блоке', async () => {
    h = await ChatHarness.create({ url: '/category/c5/cards' });
    h.draft({ categoryId: 'c5', newCategoryName: '', cards: [card('apple')] });
    h.submit('more');
    await h.answerCategories([{ id: 'c5', name: 'Food' }]);
    await h.waitFor(() => h.server.requests.length === 1, 'request');
    await h.finished();
    h.button('Create')!.focus();
    h.button('Create')!.click();
    await h.render();
    h.http.expectOne('/api/cards/c5/batch').flush({}, { status: 404, statusText: 'Not Found' });
    await h.waitFor(() => !!h.q('[id^="assistant-draft-result-"]'), 'gone block');
    const block = h.q('[id^="assistant-draft-result-"]')!;
    expect(h.text(block)).toBe('This category no longer exists. Ask for a new draft.');
    // Фокус на блоке читает его сам: второй раз через role="alert" текст не объявляется
    expect(h.q('app-assistant-draft-card [role="alert"]')).toBeNull();
    expect(h.announcement).not.toContain('no longer exists');
    expect(h.q('app-assistant-draft-card li')).toBeNull();
    expect(document.activeElement).toBe(block);
  });
});

describe('AssistantChat: «Open category»', () => {
  let h: ChatHarness;
  afterEach(() => h.destroy());

  async function saved(): Promise<HTMLAnchorElement> {
    h.draft({ categoryId: '', newCategoryName: 'Fruit', cards: [card('apple')] });
    await h.send('make');
    await h.finished();
    h.button('Create')!.click();
    await h.render();
    h.http
      .expectOne('/api/categories/with-cards')
      .flush({ category: { id: 'k1', name: 'Fruit' }, items: [{}] });
    await h.waitFor(() => !!h.q('app-assistant-draft-card a'), 'link');
    return h.q<HTMLAnchorElement>('app-assistant-draft-card a')!;
  }

  it('поверх страницы клик закрывает панель и ведёт на категорию', async () => {
    h = await ChatHarness.create();
    h.panel.overlay.set(true);
    const link = await saved();
    link.click();
    await h.waitFor(() => h.router.url === '/category/k1/cards', 'navigation');
    expect(h.panel.open()).toBe(false);
  });

  it('при сдвиге панель остаётся открытой', async () => {
    h = await ChatHarness.create();
    h.panel.overlay.set(false);
    const link = await saved();
    link.click();
    await h.waitFor(() => h.router.url === '/category/k1/cards', 'navigation');
    expect(h.panel.open()).toBe(true);
  });
});

describe('AssistantChat: «цель ввода» и заголовок панели', () => {
  let h: ChatHarness;
  let heading: HTMLElement;
  let elsewhere: HTMLButtonElement;

  afterEach(() => {
    heading.remove();
    elsewhere.remove();
    h.destroy();
  });

  async function setup(coarse: boolean): Promise<void> {
    h = await ChatHarness.create({ coarse });
    heading = document.createElement('h2');
    heading.tabIndex = -1;
    elsewhere = document.createElement('button');
    document.body.append(heading, elsewhere);
    h.chat.setPanelHeading(heading);
  }

  it('фокус на заголовке, чат готов: фокус уходит в поле', async () => {
    await setup(false);
    heading.focus();
    h.chat.focusInputFromHeading();
    await h.render();
    expect(document.activeElement).toBe(h.field);
  });

  it('пользователь успел уйти фокусом в другое место: не крадём', async () => {
    await setup(false);
    heading.focus();
    h.chat.focusInputFromHeading();
    elsewhere.focus();
    await h.render();
    expect(document.activeElement).toBe(elsewhere);
  });

  it('сенсорный экран: фокус остаётся на заголовке', async () => {
    await setup(true);
    heading.focus();
    h.chat.focusInputFromHeading();
    await h.render();
    expect(document.activeElement).toBe(heading);
  });

  it('сенсорный экран: после отправки и Retry цель ввода — заголовок, а не поле', async () => {
    await setup(true);
    h.server.respond({ network: true }, (r) => r.reply('ok'));
    h.submit('q');
    await h.waitFor(() => !!h.button('Retry'), 'Retry');
    expect(document.activeElement).toBe(heading);
    elsewhere.focus();
    h.button('Retry')!.click();
    await h.waitFor(() => h.text().includes('ok'), 'reply');
    expect(document.activeElement).toBe(heading);
  });

  it('сенсорный экран: подсказка и новый чат тоже ведут на заголовок', async () => {
    await setup(true);
    h.server.respond();
    h.button('How does Play work?')!.click();
    await h.waitFor(() => h.server.requests.length === 1, 'request');
    expect(document.activeElement).toBe(heading);
    h.chat.startNewChat();
    await h.waitFor(() => h.text().includes('How can I help?'), 'welcome');
    elsewhere.focus();
    h.chat.startNewChat(); // пустой чат: ничего не происходит
    expect(document.activeElement).toBe(elsewhere);
  });
});

// Итог черновика: фокус перенесён — объявлять нечего (блок прочтут по фокусу); фокус не перенесён
// (пользователь печатает, панель закрыта) — итог идёт в live-регион.
describe('AssistantChat: итоги черновика и объявления', () => {
  let h: ChatHarness;
  const one = { categoryId: '', newCategoryName: 'Fruit', cards: [card('apple', 'red')] };
  const two = { ...one, cards: [card('apple', 'red'), card('pear', 'green')] };
  const GONE = 'This category no longer exists. Ask for a new draft.';

  beforeEach(async () => {
    h = await ChatHarness.create();
  });
  afterEach(() => h.destroy());

  async function showDraft(args: object): Promise<void> {
    h.draft(args);
    await h.send('make');
    await h.finished();
  }

  // Create нажат; ответ сервера придёт, когда тест его отдаст.
  async function pressCreate(url: string): Promise<(body: object, status?: number) => void> {
    h.button('Create')!.click();
    await h.render();
    const request = h.http.expectOne(url);
    return (body, status = 200) => request.flush(body, { status, statusText: 'x' });
  }

  const saveOk = { category: { id: 'k1', name: 'Fruit' }, items: [{}, {}] };

  it('имена кнопок: Retry ответа — «Retry last message»; Retry черновика — «Retry creating N cards»', async () => {
    h.server.respond({ network: true });
    h.submit('q');
    await h.waitFor(() => !!h.button('Retry'), 'Retry');
    expect(h.button('Retry')!.getAttribute('aria-label')).toBe('Retry last message');
  });

  it('Retry черновика из одной карточки: «Retry creating 1 card»', async () => {
    await showDraft(one);
    const flush = await pressCreate('/api/categories/with-cards');
    flush({}, 500);
    await h.waitFor(() => !!h.button('Retry'), 'Retry');
    expect(h.button('Retry')!.getAttribute('aria-label')).toBe('Retry creating 1 card');
  });

  it('фокус перенесён на итог: сохранение и отмена не дублируются в live-регионе', async () => {
    await showDraft(two);
    h.button('Cancel')!.focus();
    h.button('Cancel')!.click();
    await h.waitFor(() => !!h.q('[id^="assistant-draft-result-"]'), 'result');
    expect(h.announcement).not.toBe('Draft cancelled');
  });

  it('сохранено, пока пользователь печатает: фокус остаётся, итог объявлен', async () => {
    await showDraft(two);
    const flush = await pressCreate('/api/categories/with-cards');
    h.field.focus();
    flush(saveOk);
    await h.waitFor(() => !!h.q('[id^="assistant-draft-result-"]'), 'result');
    expect(document.activeElement).toBe(h.field);
    expect(h.announcement).toBe('2 cards added to Fruit');
  });

  it('отмена, пока пользователь печатает: «Draft cancelled» объявлено', async () => {
    await showDraft(two);
    h.field.focus();
    h.button('Cancel')!.click();
    await h.waitFor(() => !!h.q('[id^="assistant-draft-result-"]'), 'result');
    expect(document.activeElement).toBe(h.field);
    expect(h.announcement).toBe('Draft cancelled');
  });

  it('категории нет, пока пользователь печатает: текст объявлен один раз, role="alert" нет', async () => {
    h.draft({ categoryId: 'c5', newCategoryName: '', cards: [card('apple')] });
    await h.send('make');
    await h.answerCategories([{ id: 'c5', name: 'Food' }]);
    await h.finished();
    const flush = await pressCreate('/api/cards/c5/batch');
    h.field.focus();
    flush({}, 404);
    await h.waitFor(() => !!h.q('[id^="assistant-draft-result-"]'), 'result');
    expect(h.announcement).toBe(GONE);
    expect(h.q('app-assistant-draft-card [role="alert"]')).toBeNull();
  });

  it('панель закрыта: сохранение объявлено и помечено непрочитанным, фокус не тронут', async () => {
    await showDraft(two);
    const flush = await pressCreate('/api/categories/with-cards');
    h.panel.close();
    flush(saveOk);
    await h.waitFor(() => h.announcement === '2 cards added to Fruit', 'announcement');
    expect(h.panel.unread()).toBe(true);
  });

  it('панель закрыта: ошибка сохранения — «Open the assistant to retry», метка непрочитанного', async () => {
    await showDraft(two);
    const flush = await pressCreate('/api/categories/with-cards');
    h.panel.close();
    flush({}, 500);
    await h.waitFor(
      () => h.announcement === "Couldn't create the cards. Open the assistant to retry.",
      'announcement',
    );
    expect(h.panel.unread()).toBe(true);
  });

  it('панель закрыта: «категории нет» объявлено и помечено непрочитанным', async () => {
    h.draft({ categoryId: 'c5', newCategoryName: '', cards: [card('apple')] });
    await h.send('make');
    await h.answerCategories([{ id: 'c5', name: 'Food' }]);
    await h.finished();
    const flush = await pressCreate('/api/cards/c5/batch');
    h.panel.close();
    flush({}, 404);
    await h.waitFor(() => h.announcement === GONE, 'announcement');
    expect(h.panel.unread()).toBe(true);
  });

  it('панель открыта: ошибка сохранения не объявляется второй раз (её читает role="alert")', async () => {
    await showDraft(two);
    const flush = await pressCreate('/api/categories/with-cards');
    flush({}, 500);
    await h.waitFor(() => !!h.button('Retry'), 'Retry');
    expect(h.announcement).not.toContain('Open the assistant');
    expect(h.panel.unread()).toBe(false);
  });
});
