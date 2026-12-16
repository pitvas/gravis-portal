import { computed, signal } from '@angular/core';
import { DraftCard } from '../../services/cards';
import type { HistoryMessage } from './assistant-adapter';

// Модель стенограммы: что видно в чате. Классы с signals, а не плоские данные: ответ растёт
// десятки раз в секунду, и шаблон должен перерисовывать только изменившийся ход или черновик.

// --- Черновик -------------------------------------------------------------------------------

export type DraftState =
  | 'active'
  | 'saving'
  | 'saveFailed'
  | 'saved'
  | 'cancelled'
  // Пришёл новый черновик.
  | 'replaced'
  // Категории больше нет (404 при сохранении).
  | 'gone';

// Куда попадут карточки: существующая категория или новая.
export type DraftTarget =
  | { kind: 'existing'; categoryId: string; categoryName: string }
  | { kind: 'new'; categoryName: string };

// Строка черновика. key нужен шаблону для track и для «убрать карточку»: названия в черновике
// уникальны, но ключ не зависит от текста.
export interface DraftRow extends DraftCard {
  key: number;
}

export interface SavedResult {
  count: number;
  categoryId: string;
  categoryName: string;
}

export class AssistantDraft {
  readonly target: DraftTarget;
  readonly cards;
  readonly state = signal<DraftState>('active');
  // Особый текст ошибки сохранения (лимит демо); null — обычный «Couldn't create the cards».
  readonly saveMessage = signal<string | null>(null);
  // Заполнено в состоянии saved.
  readonly saved = signal<SavedResult | null>(null);
  // Названия убранных пользователем карточек, по порядку.
  readonly removed = signal<string[]>([]);
  // Сколько карточек было в черновике, когда его показали.
  readonly initialCount: number;

  readonly count = computed(() => this.cards().length);
  // Все карточки убраны: заголовок «No cards left», Create недоступна.
  readonly empty = computed(() => this.cards().length === 0);
  // Create (или Retry после ошибки) возможна.
  readonly canSave = computed(
    () => (this.state() === 'active' || this.state() === 'saveFailed') && !this.empty(),
  );
  // Карточки ещё можно убирать, а черновик — отменить.
  readonly editable = computed(() => this.state() === 'active' || this.state() === 'saveFailed');

  constructor(
    readonly id: number,
    target: DraftTarget,
    cards: DraftCard[],
  ) {
    this.target = target;
    this.cards = signal<DraftRow[]>(cards.map((card, key) => ({ ...card, key })));
    this.initialCount = cards.length;
  }
}

// --- Ход ------------------------------------------------------------------------------------

export type TurnState =
  // До первого текста.
  | 'thinking'
  | 'streaming'
  // Модель уже вызывает propose_cards, черновика ещё нет.
  | 'preparingDraft'
  | 'done'
  | 'stopped'
  | 'error';

// reply — сеть, 5xx, 400, сбой потока, пустой ответ, предохранитель: единственная с «Retry».
export type TurnError =
  | { kind: 'reply' }
  | { kind: 'limit'; retryAfterSec: number | null }
  // Лимит помощника в демо: срока нет, повторять нечего.
  | { kind: 'demoLimit' }
  | { kind: 'unavailable' }
  | { kind: 'tooLong' };

// Части ответа в порядке появления: текст, черновик, снова текст.
export type TurnPart =
  | { kind: 'text'; key: string; text: string }
  | { kind: 'draft'; key: string; draft: AssistantDraft };

export class AssistantTurn {
  readonly parts = signal<TurnPart[]>([]);
  readonly state = signal<TurnState>('thinking');
  readonly error = signal<TurnError | null>(null);
  // Входит ли сообщение в предел чата: ответ 429/503/413 снимает его.
  readonly counted = signal(true);
  // Ответ идёт (спиннер, aria-busy).
  readonly inFlight = computed(() => {
    const state = this.state();
    return state === 'thinking' || state === 'streaming' || state === 'preparingDraft';
  });

  /** Только для хранилища. */
  readonly internal = {
    // История для модели до этого хода.
    base: [] as HistoryMessage[],
    // Тело сообщения пользователя вместе с <context>; null, пока не собрано.
    content: null as string | null,
    // Категория, открытая в момент отправки: из неё строится <context>.
    openCategoryId: null as string | null,
    // Для состояния «готовится черновик»: см. AssistantStore.refreshState.
    proposePending: false,
    handlersActive: 0,
    awaitingDone: false,
  };

  constructor(
    readonly id: number,
    // Текст пользователя без блока <context>.
    readonly text: string,
  ) {}
}
