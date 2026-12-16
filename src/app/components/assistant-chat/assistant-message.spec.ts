import { ChatHarness, card } from '../../testing/assistant-chat-harness';

describe('AssistantMessage: ход в стенограмме', () => {
  let h: ChatHarness;

  beforeEach(async () => {
    h = await ChatHarness.create();
  });
  afterEach(() => h.destroy());

  it('у сообщений sr-only префиксы «You:» и «Assistant:»', async () => {
    await h.ask('hi there', 'hello');
    const prefixes = h.qa('ol .sr-only').map((el) => el.textContent!.trim());
    expect(prefixes).toEqual(['You:', 'Assistant:']);
  });

  it('текст пользователя с переносами строк сохраняет их (pre-line) и не становится разметкой', async () => {
    h.server.respond();
    h.submit('<i>one</i>\ntwo');
    await h.waitFor(() => h.store.turns().length === 1, 'turn');
    const bubble = h.q('ol p')!;
    expect(bubble.className).toContain('whitespace-pre-line');
    expect(bubble.querySelector('i')).toBeNull();
    expect(bubble.textContent).toContain('<i>one</i>\ntwo');
  });

  it('Thinking… со спиннером до первого текста, спиннер скрыт от AT', async () => {
    await h.send('q');
    const spinner = h.q('ol mat-spinner')!;
    expect(spinner.getAttribute('aria-hidden')).toBe('true');
    expect(h.text(h.q('ol')!)).toContain('Thinking…');
  });

  it('вызов propose_cards идёт: «Preparing your cards…» и пояснение; Stop заменяет блок строкой «Stopped»', async () => {
    const request = await h.send('make');
    request.toolCallStart(
      'p1',
      'propose_cards',
      '{"categoryId":"","newCategoryName":"Fruit","cards":[',
    );
    await h.waitFor(() => h.text().includes('Preparing your cards…'), 'preparing block');
    expect(h.text(h.q('ol')!)).toContain('This can take up to 10 seconds.');
    expect(h.text(h.action)).toBe('Stop');

    h.action.click();
    await h.waitFor(() => !h.text().includes('Preparing your cards…'), 'block replaced');
    expect(h.text(h.q('ol')!)).toContain('Stopped');
    expect(h.q('app-assistant-draft-card')).toBeNull();
  });

  it('текст до черновика остаётся, после черновика приходит завершающий текст отдельной карточкой', async () => {
    h.server.respond(
      (r) =>
        r
          .text('Here is a draft.')
          .endText()
          .toolCall('p1', 'propose_cards', {
            categoryId: '',
            newCategoryName: 'Fruit',
            cards: [card('apple')],
          })
          .finish(),
      (r) => r.reply('Press Create to save it.'),
    );
    await h.send('make');
    await h.finished();
    const parts = h.qa('ol > li > app-assistant-message > div > div:last-child > *');
    expect(parts.map((el) => el.tagName.toLowerCase())).toEqual([
      'div',
      'app-assistant-draft-card',
      'div',
    ]);
    expect(h.text(parts[0])).toContain('Here is a draft.');
    expect(h.text(parts[2])).toContain('Press Create to save it.');
  });

  it('карточка с ошибкой ответа: иконка и текст, а не только цвет; role="alert"', async () => {
    h.server.respond({ network: true });
    h.submit('q');
    await h.waitFor(() => !!h.q('ol [role="alert"]'), 'alert');
    const alert = h.q('ol [role="alert"]')!;
    expect(alert.querySelector('mat-icon')!.getAttribute('aria-hidden')).toBe('true');
    expect(h.text(alert)).toContain("Couldn't get a reply.");
  });
});
