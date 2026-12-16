import { ChatHarness, card } from '../../testing/assistant-chat-harness';

describe('AssistantChat: пустой чат и разговор', () => {
  let h: ChatHarness;

  afterEach(() => h.destroy());

  describe('пустой чат', () => {
    beforeEach(async () => {
      h = await ChatHarness.create();
    });

    it('приветствие дословно, поле и Send aria-disabled', () => {
      expect(h.text(h.q('h3')!)).toBe('How can I help?');
      expect(h.el.textContent).toContain(
        'Ask how Gravis works, or have me prepare a category or cards. Nothing is saved until you press Create.',
      );
      expect(h.action.getAttribute('aria-disabled')).toBe('true');
      expect(h.text(h.action)).toBe('Send');
      expect(h.field.getAttribute('placeholder')).toBe('Ask a question or request cards');
      expect(h.q('label[for="assistant-message-field"]')!.textContent).toBe('Message');
    });

    it('две подсказки вне категории, «Add 10 more cards here» нет', () => {
      const list = h.q('ul[role="list"]')!;
      expect([...list.querySelectorAll('button')].map((b) => h.text(b))).toEqual([
        'How does Play work?',
        'Create a category with 10 cards',
      ]);
    });

    it('конвейер региона: «Conversation», фокусируемый, сам не live', () => {
      const region = h.q('[role="region"]')!;
      expect(region.getAttribute('aria-label')).toBe('Conversation');
      expect(region.getAttribute('tabindex')).toBe('0');
      expect(region.hasAttribute('aria-live')).toBe(false);
    });

    it('в нижней зоне постоянная строка о данных', () => {
      expect(h.el.textContent).toContain(
        "Messages and related cards are sent to Anthropic's Claude. It can make mistakes.",
      );
    });

    it('клик по подсказке отправляет её текст, подсказки исчезают, фокус в поле', async () => {
      h.server.respond(); // поток остаётся открытым
      h.button('How does Play work?')!.click();
      await h.waitFor(() => h.server.requests.length === 1, 'request');
      const user = h.server.last.sent.at(-1)!;
      expect(user.role).toBe('user');
      expect(user.content).toContain('How does Play work?');
      expect(h.q('ul[role="list"]')).toBeNull();
      expect(h.text(h.q('ol')!)).toContain('You: How does Play work?');
      expect(document.activeElement).toBe(h.field);
    });
  });

  describe('внутри категории', () => {
    it('третья подсказка «Add 10 more cards here»', async () => {
      h = await ChatHarness.create({ url: '/category/c1/cards' });
      expect(h.qa('ul[role="list"] button').map((b) => h.text(b))).toEqual([
        'How does Play work?',
        'Create a category with 10 cards',
        'Add 10 more cards here',
      ]);
    });
  });

  describe('ответ частями и Stop', () => {
    beforeEach(async () => {
      h = await ChatHarness.create();
    });

    it('Thinking… до первого текста, затем текст растёт в одной карточке, Send → Stop', async () => {
      const request = await h.send('Hi');
      expect(h.text(h.q('ol')!)).toContain('Thinking…');
      expect(h.text(h.action)).toBe('Stop');
      expect(h.q('[aria-busy="true"]')).not.toBeNull();

      request.text('Hel');
      await h.waitFor(() => h.text(h.q('ol')!).includes('Hel'), 'first chunk');
      expect(h.text(h.q('ol')!)).not.toContain('Thinking…');
      expect(h.q('ol mat-spinner')).toBeNull();

      request.text('lo');
      await h.waitFor(() => h.text(h.q('ol')!).includes('Hello'), 'second chunk');
      expect(h.qa('ol p').filter((p) => h.text(p) === 'Hello').length).toBe(1);
    });

    it('куски потока не попадают в live-регион: «Assistant is replying», затем один раз полный ответ', async () => {
      const spy = vi.spyOn(h.panel, 'announce');
      const request = await h.send('Hi');
      request.text('Hel');
      await h.waitFor(() => h.text(h.q('ol')!).includes('Hel'), 'chunk');
      request.text('lo');
      await h.waitFor(() => h.text(h.q('ol')!).includes('Hello'), 'chunk');
      expect(spy.mock.calls.map((c) => c[0])).toEqual(['Assistant is replying']);
      request.endText().finish();
      await h.finished();
      expect(spy.mock.calls.map((c) => c[0])).toEqual([
        'Assistant is replying',
        'Assistant replied: Hello',
      ]);
      expect(h.panel.unread()).toBe(false);
    });

    it('Stop прерывает запрос, текст остаётся, строка «Stopped», кнопка снова Send — тот же элемент, фокус на ней', async () => {
      const request = await h.send('Hi');
      request.text('Part');
      await h.waitFor(() => h.text(h.q('ol')!).includes('Part'), 'chunk');
      const button = h.action;
      button.focus();
      button.click();
      await h.waitFor(() => h.text(h.action) === 'Send', 'Send again');
      expect(request.aborted).toBe(true);
      expect(h.action).toBe(button);
      expect(document.activeElement).toBe(button);
      expect(h.text(h.q('ol')!)).toContain('Part');
      expect(h.text(h.q('ol')!)).toContain('Stopped');
      expect(h.q('[aria-busy="true"]')).toBeNull();
    });

    it('пока идёт ответ, Enter ничего не делает, а набирать можно', async () => {
      await h.send('Hi');
      h.type('next');
      const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      h.field.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      await h.render();
      expect(h.server.requests.length).toBe(1);
      expect(h.field.value).toBe('next');
    });
  });

  describe('безопасный текст ответа', () => {
    beforeEach(async () => {
      h = await ChatHarness.create();
    });

    it('<b>, <script> и ** остаются текстом, разметки нет', async () => {
      await h.ask('q', '<b>bold</b> **x** <script>alert(1)</script>');
      const reply = h.q('ol')!;
      expect(reply.querySelector('b, script, strong')).toBeNull();
      expect(h.text(reply)).toContain('<b>bold</b> **x** <script>alert(1)</script>');
    });

    it('строки «1. …» складываются в <ol start>, остальное — абзацы с переносами', async () => {
      await h.ask('q', 'Steps:\n3. open\n4. press\n\nDone');
      const list = h.q('ol ol')!;
      expect(list.getAttribute('start')).toBe('3');
      expect([...list.querySelectorAll('li')].map((li) => h.text(li))).toEqual(['open', 'press']);
      expect(h.qa('ol p').map((p) => h.text(p))).toContain('Done');
    });
  });
});

describe('AssistantChat: черновик', () => {
  let h: ChatHarness;

  afterEach(() => h.destroy());

  const fruits = {
    categoryId: '',
    newCategoryName: 'Fruit',
    cards: [card('apple', 'red'), card('pear', 'green', 'sweet'), card('plum', 'purple')],
  };

  const rows = () => h.qa('app-assistant-draft-card li');
  const removeButtons = () => h.qa<HTMLButtonElement>('app-assistant-draft-card li button');
  const create = () => h.button('Create')!;

  it('черновик показан, запросов на запись нет; заголовок, строки, заметки, имена кнопок', async () => {
    h = await ChatHarness.create();
    h.draft(fruits);
    await h.send('make fruit');
    await h.finished();
    h.http.expectNone((r) => r.method !== 'GET');
    expect(h.text(h.q('app-assistant-draft-card h3')!)).toBe('3 cards for new category "Fruit"');
    expect(rows().length).toBe(3);
    expect(h.text(rows()[1])).toContain('pear');
    expect(h.text(rows()[1])).toContain('green');
    expect(h.text(rows()[1])).toContain('Notes: sweet');
    expect(removeButtons().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Remove card apple',
      'Remove card pear',
      'Remove card plum',
    ]);
    expect(create().getAttribute('aria-label')).toBe('Create 3 cards');
  });

  it('убрать карточку: число обновляется, объявление, фокус на «Remove» следующей строки', async () => {
    h = await ChatHarness.create();
    h.draft(fruits);
    await h.send('make fruit');
    await h.finished();
    removeButtons()[0].focus();
    removeButtons()[0].click();
    await h.waitFor(() => rows().length === 2, 'row removed');
    expect(h.text(h.q('app-assistant-draft-card h3')!)).toBe('2 cards for new category "Fruit"');
    expect(create().getAttribute('aria-label')).toBe('Create 2 cards');
    expect(h.announcement).toBe('Card removed, 2 left');
    expect(document.activeElement).toBe(removeButtons()[0]);
    expect(removeButtons()[0].getAttribute('aria-label')).toBe('Remove card pear');

    // у последней строки фокус идёт на предыдущую
    removeButtons()[1].click();
    await h.waitFor(() => rows().length === 1, 'row removed');
    expect(document.activeElement).toBe(removeButtons()[0]);
  });

  it('убрана средняя строка: фокус на «Remove» той, что заняла её место', async () => {
    h = await ChatHarness.create();
    h.draft(fruits);
    await h.send('make fruit');
    await h.finished();
    removeButtons()[1].focus();
    removeButtons()[1].click(); // pear
    await h.waitFor(() => rows().length === 2, 'row removed');
    expect(document.activeElement).toBe(removeButtons()[1]);
    expect(removeButtons()[1].getAttribute('aria-label')).toBe('Remove card plum');
  });

  it('убраны все: «No cards left», Create aria-disabled, Cancel доступна, фокус на заголовке', async () => {
    h = await ChatHarness.create();
    h.draft({ ...fruits, cards: [card('apple')] });
    await h.send('make fruit');
    await h.finished();
    removeButtons()[0].focus();
    removeButtons()[0].click();
    await h.waitFor(() => rows().length === 0, 'row removed');
    const heading = h.q('app-assistant-draft-card h3')!;
    expect(h.text(heading)).toBe('No cards left');
    expect(h.el.textContent).toContain('All cards removed. Ask for a new draft.');
    expect(create().getAttribute('aria-disabled')).toBe('true');
    expect(h.button('Cancel')!.getAttribute('aria-disabled')).toBeNull();
    expect(document.activeElement).toBe(heading);
    create().click();
    await h.render();
    h.http.expectNone(() => true);
  });

  it('Create: ровно один POST без убранной карточки, во время сохранения кнопки aria-disabled', async () => {
    h = await ChatHarness.create();
    h.draft(fruits);
    await h.send('make fruit');
    await h.finished();
    removeButtons()[1].click(); // pear
    await h.waitFor(() => rows().length === 2, 'row removed');

    create().focus();
    create().click();
    create().click(); // повторный клик второго запроса не создаёт
    await h.render();
    const req = h.http.expectOne('/api/categories/with-cards');
    expect(req.request.body).toEqual({
      name: 'Fruit',
      cards: [
        { title: 'apple', definition: 'red' },
        { title: 'plum', definition: 'purple' },
      ],
    });
    expect(h.announcement).toBe('Creating cards');
    const primary = h.button('Creating…')!;
    expect(primary.getAttribute('aria-disabled')).toBe('true');
    expect(primary.getAttribute('aria-label')).toBe('Create 2 cards');
    // спиннер и текст в одной строке: общая flex-обёртка, а не два блока друг над другом
    const spinner = primary.querySelector('mat-spinner')!;
    expect(spinner.parentElement!.classList.contains('inline-flex')).toBe(true);
    expect(spinner.parentElement!.textContent).toContain('Creating…');
    expect(h.button('Cancel')!.getAttribute('aria-disabled')).toBe('true');
    for (const remove of removeButtons()) {
      expect(remove.getAttribute('aria-disabled')).toBe('true');
    }
    // нажатие по aria-disabled «Remove» ничего не убирает
    removeButtons()[0].click();
    await h.render();
    expect(rows().length).toBe(2);

    req.flush({
      category: { id: 'k1', name: 'Fruit' },
      items: [
        { id: 'a', title: 'apple', definition: 'red', notes: '' },
        { id: 'b', title: 'plum', definition: 'purple', notes: '' },
      ],
    });
    await h.waitFor(() => !!h.q('[id^="assistant-draft-result-"]'), 'result');
    const result = h.q('[id^="assistant-draft-result-"]')!;
    expect(h.text(result)).toContain('2 cards added to Fruit');
    const link = result.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/category/k1/cards');
    expect(link.getAttribute('aria-label')).toBe('Open category Fruit');
    expect(document.activeElement).toBe(result);
    expect(h.router.url).toBe('/');
  });

  it('в открытой категории ссылки «Open category» нет', async () => {
    h = await ChatHarness.create({ url: '/category/c9/cards' });
    h.draft({ categoryId: 'c9', newCategoryName: '', cards: [card('apple')] });
    // Перед отправкой хранилище узнаёт имя открытой категории: ответ уходит после этого запроса.
    h.submit('more');
    await h.answerCategories([{ id: 'c9', name: 'Food' }]);
    await h.waitFor(() => h.server.requests.length === 1, 'request');
    await h.finished();
    create().click();
    await h.render();
    h.http
      .expectOne('/api/cards/c9/batch')
      .flush({ items: [{ id: 'x', title: 'apple', definition: 'apple def', notes: '' }] });
    await h.waitFor(() => !!h.q('[id^="assistant-draft-result-"]'), 'result');
    const result = h.q('[id^="assistant-draft-result-"]')!;
    expect(h.text(result)).toContain('1 card added to Food');
    expect(result.querySelector('a')).toBeNull();
  });
});
