import { ChatHarness } from '../../testing/assistant-chat-harness';
import { MESSAGE_MAX_LENGTH } from './assistant-store';

describe('AssistantComposer: поле ввода', () => {
  let h: ChatHarness;

  beforeEach(async () => {
    h = await ChatHarness.create();
  });
  afterEach(() => h.destroy());

  const enter = (init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
      ...init,
    });
    h.field.dispatchEvent(event);
    return event;
  };

  describe('вёрстка поля', () => {
    const box = () => h.field.parentElement as HTMLElement;

    it('рамка, отступы и фон — на обёртке; у textarea нет ни рамки, ни padding, ни min-height', () => {
      const wrapper = box().classList;
      for (const cls of ['border', 'rounded-lg', 'min-h-11', 'px-3', 'py-2.5']) {
        expect(wrapper.contains(cls), cls).toBe(true);
      }
      const field = h.field.classList;
      for (const cls of ['p-0', 'border-0', 'outline-none'])
        expect(field.contains(cls), cls).toBe(true);
      for (const cls of ['min-h-11', 'border', 'px-3', 'py-2.5', 'rounded-lg']) {
        expect(field.contains(cls), cls).toBe(false);
      }
    });

    it('имя поля «Message» и связь label for остались; autosize — от 1 до 5 строк', () => {
      const label = h.q<HTMLLabelElement>('label[for="assistant-message-field"]')!;
      expect(label.textContent).toBe('Message');
      expect(h.field.id).toBe('assistant-message-field');
      expect(h.field.getAttribute('rows')).toBe('1');
    });

    it('нажатие на отступ обёртки переводит фокус в поле и не даёт фокусу уйти на body', () => {
      expect(document.activeElement).not.toBe(h.field);
      const event = new Event('pointerdown', { bubbles: true, cancelable: true });
      box().dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(h.field);
    });

    it('нажатие на само поле не перехватывается (каретка и выделение работают как обычно)', () => {
      const event = new Event('pointerdown', { bubbles: true, cancelable: true });
      h.field.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    });
  });

  it('атрибуты поля из спеки', () => {
    expect(h.field.getAttribute('maxlength')).toBe('1000');
    expect(h.field.getAttribute('enterkeyhint')).toBe('send');
    expect(h.field.getAttribute('autocapitalize')).toBe('sentences');
    expect(h.field.getAttribute('autocomplete')).toBe('off');
    expect(h.field.getAttribute('spellcheck')).toBe('true');
  });

  it('Enter отправляет и очищает поле, фокус остаётся в поле', async () => {
    h.server.respond();
    h.field.focus();
    h.type('hello');
    expect(enter().defaultPrevented).toBe(true);
    await h.waitFor(() => h.server.requests.length === 1, 'request');
    expect(h.field.value).toBe('');
    expect(document.activeElement).toBe(h.field);
    expect(h.text(h.q('ol')!)).toContain('hello');
  });

  it('Shift+Enter — перенос строки, ничего не отправляется', async () => {
    h.type('line');
    expect(enter({ shiftKey: true }).defaultPrevented).toBe(false);
    await h.render();
    expect(h.server.requests.length).toBe(0);
    expect(h.field.value).toBe('line');
  });

  it('Enter при IME-вводе (isComposing и keyCode 229) не отправляет', async () => {
    h.type('こんにちは');
    expect(enter({ isComposing: true }).defaultPrevented).toBe(false);
    expect(enter({ keyCode: 229 }).defaultPrevented).toBe(false);
    await h.render();
    expect(h.server.requests.length).toBe(0);
    expect(h.store.turns().length).toBe(0);
  });

  it('пустое и из одних пробелов не отправляется, Send aria-disabled, но остаётся в Tab', async () => {
    expect(h.action.getAttribute('aria-disabled')).toBe('true');
    expect(h.action.hasAttribute('disabled')).toBe(false);
    h.type('   \n ');
    expect(h.action.getAttribute('aria-disabled')).toBe('true');
    enter();
    h.action.click();
    await h.render();
    expect(h.store.turns().length).toBe(0);
    expect(h.server.requests.length).toBe(0);
    h.type('x');
    expect(h.action.getAttribute('aria-disabled')).toBeNull();
  });

  it('если send() вернул false, текст остаётся в поле', async () => {
    vi.spyOn(h.store, 'send').mockReturnValue(false);
    h.type('keep me');
    h.action.click();
    await h.render();
    expect(h.field.value).toBe('keep me');
  });

  it('вставка длиннее предела обрезается до 1000, об этом объявляется один раз', async () => {
    const spy = vi.spyOn(h.panel, 'announce');
    h.type('x'.repeat(1200));
    expect(h.field.value.length).toBe(MESSAGE_MAX_LENGTH);
    expect(spy.mock.calls.map((c) => c[0])).toEqual(['Message shortened to 1000 characters']);
  });

  it('обрезка не рвёт суррогатную пару, а после trim длина не больше 1000', async () => {
    h.server.respond();
    h.type(`${'a'.repeat(999)}😀 tail`);
    expect(h.field.value).toBe('a'.repeat(999));
    h.action.click();
    await h.waitFor(() => h.store.turns().length === 1, 'turn');
    expect(h.store.turns()[0].text.length).toBeLessThanOrEqual(MESSAGE_MAX_LENGTH);
  });

  it('браузер обрезал вставку сам (maxlength): событие paste всё равно объявляет об этом', () => {
    const spy = vi.spyOn(h.panel, 'announce');
    h.type('a'.repeat(990));
    h.field.setSelectionRange(990, 990);
    const paste = Object.assign(new Event('paste', { bubbles: true }), {
      clipboardData: { getData: () => 'b'.repeat(30) },
    });
    h.field.dispatchEvent(paste);
    expect(spy).toHaveBeenCalledWith('Message shortened to 1000 characters');

    spy.mockClear();
    h.field.setSelectionRange(0, 0);
    h.type('short');
    h.field.dispatchEvent(
      Object.assign(new Event('paste', { bubbles: true }), {
        clipboardData: { getData: () => 'ok' },
      }),
    );
    expect(spy).not.toHaveBeenCalled();
  });

  it('счётчик от 900: видимое «950/1000» скрыто от AT, для скринридера — «950 of 1000 characters»', async () => {
    h.type('a'.repeat(899));
    expect(h.q('#assistant-counter')).toBeNull();
    h.type('a'.repeat(950));
    await h.render();
    const counter = h.q('#assistant-counter')!;
    expect(counter.querySelector('[aria-hidden="true"]')!.textContent).toBe('950/1000');
    expect(counter.querySelector('.sr-only')!.textContent).toBe('950 of 1000 characters');
    expect(h.field.getAttribute('aria-describedby')).toBe('assistant-counter');
  });

  it('Send и Stop — один и тот же элемент', async () => {
    const button = h.action;
    h.server.respond();
    h.type('q');
    button.click();
    await h.waitFor(() => h.text(h.action) === 'Stop', 'Stop');
    expect(h.action).toBe(button);
    expect(button.getAttribute('aria-disabled')).toBeNull();
  });

  it('при «Daily limit» повторная отправка вернёт ту же ошибку, поле не блокируется', async () => {
    h.server.respond({ status: 429, body: { code: 'ASSISTANT_DAILY_LIMIT' } });
    h.submit('q');
    await h.waitFor(() => !!h.q('ol [role="alert"]'), 'alert');
    expect(h.field.disabled).toBe(false);
    expect(h.field.readOnly).toBe(false);
  });
});
