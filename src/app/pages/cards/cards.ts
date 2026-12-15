import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  OnInit,
  signal,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { KeyValuePipe } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { EMPTY, Subject, catchError, concatMap, filter, map, merge, switchMap, tap } from 'rxjs';
import { CardsService, Card } from '../../services/cards';
import { AddCardDialog, AddCardDialogData } from '../../components/add-card-dialog/add-card-dialog';
import { ConfirmDialog, confirmDialogConfig } from '../../components/confirm-dialog/confirm-dialog';
import { PlayDialog } from '../../components/play-dialog/play-dialog';
import { neighborId } from '../../services/list-focus';
import { SearchService } from '../../services/search';
import { NotifyService } from '../../services/notify';

// Играть можно только когда набралось достаточно карточек.
const MIN_CARDS_TO_PLAY = 10;
// Задержка появления и скрытия тултипа на Play, мс.
const PLAY_HINT_DELAY_MS = 1000;
const PLAY_HINT_TEXT = `Add at least ${MIN_CARDS_TO_PLAY} cards to play`;

@Component({
  selector: 'app-cards',
  imports: [
    KeyValuePipe,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
  ],
  templateUrl: './cards.html',
  styleUrl: './cards.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Cards implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private destroyed = false;
  readonly cardsService = inject(CardsService);
  readonly search = inject(SearchService);

  private readonly playButton = viewChild<ElementRef<HTMLElement>>('playButton');
  private readonly addButton = viewChild<ElementRef<HTMLElement>>('addButton');
  private readonly results = viewChild<ElementRef<HTMLElement>>('results');
  private readonly editButtons = viewChildren('editButton', { read: ElementRef<HTMLElement> });

  // Retry — отдельные триггеры: toObservable(signal) молчит, если значение не изменилось.
  private readonly retryList$ = new Subject<void>();
  private readonly retrySearch$ = new Subject<void>();

  readonly playHintDelay = PLAY_HINT_DELAY_MS;

  readonly categoryId = signal('');
  readonly expandedCards = signal<ReadonlySet<string>>(new Set());
  // Пустота — того списка, что на экране; Play и Add считаются по полному (`cards`).
  readonly isEmpty = computed(() => Object.keys(this.cardsService.shown()).length === 0);
  // Запрос и категория меняются вместе (переход в другую категорию сбрасывает запрос):
  // одним computed, чтобы в поиск не ушла пара «новая категория + прежний запрос».
  private readonly searchTarget = computed(() => ({
    id: this.categoryId(),
    query: this.search.query(),
  }));
  readonly canPlay = computed(
    () => Object.keys(this.cardsService.cards()).length >= MIN_CARDS_TO_PLAY,
  );

  // Подсказку «почему Play недоступна» показываем только на загруженном списке.
  readonly showPlayHint = computed(
    () => !this.cardsService.isLoading() && !this.cardsService.hasError() && !this.canPlay(),
  );

  // Пустое сообщение: MatTooltip не показывается и не вешает aria-describedby, поэтому
  // скринридер не услышит «добавьте 10» при доступной кнопке или во время загрузки.
  readonly playHint = computed(() => (this.showPlayHint() ? PLAY_HINT_TEXT : ''));

  // Текст для постоянного live-региона — см. комментарий в шаблоне. Число читаем
  // через untracked: сообщение меняется только со статусом загрузки, иначе каждое
  // add/delete дублировало бы snackbar в скринридере.
  readonly statusMessage = computed(() => {
    if (this.cardsService.searchPending() || this.cardsService.isSearching())
      return this.searchMessage();
    if (this.cardsService.isLoading()) return 'Loading cards';
    if (this.cardsService.hasError()) return 'Could not load cards';
    const count = untracked(() => Object.keys(this.cardsService.cards()).length);
    if (!count) return 'No cards yet';
    return count === 1 ? '1 card loaded' : `${count} cards loaded`;
  });

  // «Searching» всегда стоит между двумя итогами — см. Category.
  private searchMessage(): string {
    if (this.cardsService.searchPending() || this.cardsService.shownLoading())
      return 'Searching cards';
    if (this.cardsService.shownError()) return 'Could not search cards';
    const count = untracked(() => Object.keys(this.cardsService.found()).length);
    if (!count) return 'No cards found';
    return count === 1 ? '1 card found' : `${count} cards found`;
  }

  constructor() {
    // Применённый запрос уходит в сервис вместе с категорией; первый прогон (запрос пуст)
    // заодно сбрасывает поиск, оставшийся от прошлого захода. Retry поиска молчит, пока в пути
    // новый запрос: иначе в поле остался бы один запрос, а в списке другой. switchMap отменяет
    // прежний запрос поиска и не трогает загрузку списка (у неё свой конвейер).
    merge(
      toObservable(this.searchTarget),
      this.retrySearch$.pipe(
        filter(() => !this.cardsService.searchPending()),
        map(() => ({ id: this.categoryId(), query: this.cardsService.searchQuery() })),
      ),
    )
      .pipe(
        switchMap(({ id, query }) => this.cardsService.search(id, query)),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      // Запрос поиска отменит takeUntilDestroyed; здесь только сбрасываем найденное.
      this.cardsService.resetSearch(this.categoryId());
    });
    // Подписка на paramMap, а не route.snapshot: при переходе между категориями роутер
    // переиспользует этот же экземпляр компонента, ngOnInit больше не вызовется,
    // и снимок параметров остался бы от прошлой категории. Загрузка — вход, смена :id и Retry;
    // switchMap отменяет запрос прежней категории, а ответы не в том порядке не страшны.
    merge(
      this.route.paramMap.pipe(
        map((params) => params.get('id') ?? ''),
        tap((id) => {
          this.categoryId.set(id);
          this.expandedCards.set(new Set());
          // Смена :id сбрасывает запрос (область та же, поэтому Header сам этого не увидит).
          this.search.enter('cards');
        }),
      ),
      this.retryList$.pipe(map(() => this.categoryId())),
    )
      .pipe(
        switchMap((id) => this.cardsService.loadCards(id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  onRetry(): void {
    if (this.cardsService.isSearching()) this.retrySearch$.next();
    else this.retryList$.next();
    // Кнопка Retry исчезает при переходе в loading, и фокус ушёл бы в body.
    // Контейнер результата живёт всегда — переносим фокус на него после рендера.
    afterNextRender(() => this.results()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  // «Clear» в строке результатов (< 768 px) — см. Category.onClearSearch.
  onClearSearch(): void {
    this.search.clear();
    afterNextRender(() => this.results()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  onAddCard(): void {
    // Запись выполняет сам диалог (save) — см. onAddCategory. Категорию фиксируем на
    // момент отправки: пока запрос летит, пользователь может уйти в другую, и ответ
    // не должен дописать карточку в чужой список (за стор отвечает ownsStore()).
    // Конвейер в диалоге отписывается от триггера до отправки, но не от запроса:
    // отписка от HttpClient обрывает его (xhr.abort), а запись должна доехать.
    this.openCardDialog({
      save: (card) => {
        const categoryId = this.categoryId();
        return this.cardsService.addCard(categoryId, card).pipe(
          tap((res) => {
            this.cardsService.addCardToState(categoryId, res.id, {
              title: res.title,
              definition: res.definition,
              notes: res.notes,
            });
            this.notify.success('Card added successfully');
          }),
        );
      },
    });
  }

  onEditCard(cardId: string, card: Card): void {
    this.openCardDialog({
      card,
      save: (result) => {
        const categoryId = this.categoryId();
        return this.cardsService.updateCard(categoryId, cardId, result).pipe(
          tap(() => {
            this.cardsService.updateCardInState(categoryId, cardId, result);
            this.notify.success('Card updated successfully');
          }),
        );
      },
    });
  }

  onDeleteCard(cardId: string, title: string): void {
    this.dialog
      .open(
        ConfirmDialog,
        confirmDialogConfig({
          title: 'Delete Card',
          message: `Are you sure you want to delete "${title}"?`,
        }),
      )
      .afterClosed()
      .pipe(
        filter((confirmed: boolean) => confirmed),
        // ДО concatMap: см. Category.onDeleteCategory — отправленный DELETE уход со страницы
        // не отменяет, а tap внутреннего запроса обновит стор.
        takeUntilDestroyed(this.destroyRef),
        concatMap(() => {
          // Категорию фиксируем на момент подтверждения: ответ может прийти уже на другой странице.
          const categoryId = this.categoryId();
          return this.cardsService.deleteCard(categoryId, cardId).pipe(
            tap(() => {
              const next = neighborId(this.cardIds(), cardId);
              this.cardsService.removeCardFromState(categoryId, cardId);
              this.focusAfterDelete(next);
              this.notify.success('Card deleted successfully');
            }),
            catchError(() => {
              this.notify.error('Failed to delete card');
              return EMPTY;
            }),
          );
        }),
      )
      .subscribe();
  }

  // Три режима игры отличаются только флагами reversed/quiz.
  onPlayModeFirst(): void {
    this.openPlayDialog({ reversed: false, quiz: false });
  }

  onPlayModeSecond(): void {
    this.openPlayDialog({ reversed: true, quiz: false });
  }

  onPlayModeThird(): void {
    this.openPlayDialog({ reversed: false, quiz: true });
  }

  toggleNotes(cardId: string): void {
    this.expandedCards.update((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) {
        next.delete(cardId);
      } else {
        next.add(cardId);
      }
      return next;
    });
  }

  isExpanded(cardId: string): boolean {
    return this.expandedCards().has(cardId);
  }

  notesId(cardId: string): string {
    return `card-notes-${cardId}`;
  }

  private cardIds(): string[] {
    return this.editButtons().map((b) => b.nativeElement.dataset['id'] ?? '');
  }

  // Карточка уже убрана из стора, но из DOM уйдёт только после рендера — фокус
  // переносим тогда: на «Edit» соседней карточки (у карточки нет главной ссылки),
  // а если список опустел — на Add Card.
  private focusAfterDelete(neighbor: string | undefined): void {
    // Ответ DELETE может прийти после ухода со страницы (запись не отменяем):
    // инжектор уничтоженного компонента для afterNextRender уже недоступен.
    if (this.destroyed) return;
    afterNextRender(
      () => {
        const edit = this.editButtons().find((b) => b.nativeElement.dataset['id'] === neighbor);
        // Последняя карточка выдачи: на её месте плашка «No … match», фокус — на контейнер.
        const fallback = this.cardsService.isSearching() ? this.results() : this.addButton();
        (edit ?? fallback)?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  private openCardDialog(data: AddCardDialogData): void {
    this.dialog.open(AddCardDialog, { width: '90vw', maxWidth: '500px', data });
  }

  private openPlayDialog(mode: { reversed: boolean; quiz: boolean }): void {
    this.dialog.open(PlayDialog, {
      width: '90vw',
      maxWidth: '500px',
      data: { cards: Object.values(this.cardsService.cards()), ...mode },
      // Диалог открывается из mat-menu: «предыдущий активный» элемент (пункт меню)
      // уже уничтожен, поэтому возвращаем фокус на кнопку Play явно.
      restoreFocus: this.playButton()?.nativeElement ?? true,
    });
  }
}
