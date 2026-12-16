import { InjectionToken, Signal, Type } from '@angular/core';

// Что оболочка панели знает о содержимом. Интерфейс, а не класс чата: класс лежит в ленивом чанке,
// и импортировать его в оболочку нельзя (импорт типа стирается при сборке и чанк не тянет).
export interface AssistantContent {
  /** В чате есть что очищать: «New chat» в шапке панели иначе aria-disabled. */
  readonly canStartNewChat: Signal<boolean>;
  /** «New chat» из шапки: с несохранённым черновиком сначала окно подтверждения. */
  startNewChat(): void;
  /** Заголовок панели: «цель ввода» на сенсорном экране (там поле не фокусируем, чтобы не открывать клавиатуру). */
  setPanelHeading(heading: HTMLElement): void;
  /** Панель открыта и фокус стоит на заголовке: перенести его на поле (не на сенсорном экране). */
  focusInputFromHeading(): void;
}

// Загрузчик содержимого панели. Динамический import() выносит чат в отдельный чанк: пока панель
// ни разу не открыли, его код не запрашивается. Токен, а не прямой вызов, чтобы тесты могли
// подставить загрузчик и проверить ошибку и повтор.
export type AssistantChatLoader = () => Promise<Type<AssistantContent>>;

export const ASSISTANT_CHAT_LOADER = new InjectionToken<AssistantChatLoader>(
  'ASSISTANT_CHAT_LOADER',
  {
    providedIn: 'root',
    factory: () => () => import('../assistant-chat/assistant-chat').then((m) => m.AssistantChat),
  },
);
