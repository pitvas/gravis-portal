import { TestBed } from '@angular/core/testing';
import { AssistantPanelState } from './assistant-panel';

describe('AssistantPanelState', () => {
  let state: AssistantPanelState;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [AssistantPanelState] });
    state = TestBed.inject(AssistantPanelState);
  });

  it('по умолчанию закрыта, без метки и без объявления', () => {
    expect(state.open()).toBe(false);
    expect(state.unread()).toBe(false);
    expect(state.announcement()).toBe('');
  });

  it('режим «поверх» по умолчанию выключен', () => {
    expect(state.overlay()).toBe(false);
  });

  it('toggle открывает и закрывает', () => {
    state.toggle();
    expect(state.open()).toBe(true);
    state.toggle();
    expect(state.open()).toBe(false);
  });

  it('метка нового ставится только пока панель закрыта', () => {
    state.open.set(true);
    state.markUnread();
    expect(state.unread()).toBe(false);
    state.close();
    state.markUnread();
    expect(state.unread()).toBe(true);
  });

  it('открытие снимает метку нового', () => {
    state.markUnread();
    state.show();
    expect(state.unread()).toBe(false);
  });

  it('announce кладёт текст, а повтор того же текста снова меняет значение', () => {
    state.announce('Card removed, 9 left');
    const first = state.announcement();
    state.announce('Card removed, 9 left');
    expect(first.trim()).toBe('Card removed, 9 left');
    expect(state.announcement().trim()).toBe('Card removed, 9 left');
    expect(state.announcement()).not.toBe(first);
  });
});
