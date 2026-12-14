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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { KeyValuePipe } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { filter } from 'rxjs';
import { CardsService, Card } from '../../services/cards';
import { AddCardDialog } from '../../components/add-card-dialog/add-card-dialog';
import { ConfirmDialog, confirmDialogConfig } from '../../components/confirm-dialog/confirm-dialog';
import { PlayDialog } from '../../components/play-dialog/play-dialog';
import { neighborId } from '../../services/list-focus';
import { NotifyService } from '../../services/notify';

// Играть можно только когда набралось достаточно карточек.
const MIN_CARDS_TO_PLAY = 10;

@Component({
  selector: 'app-cards',
  imports: [KeyValuePipe, MatButtonModule, MatIconModule, MatMenuModule, MatProgressSpinnerModule],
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

  private readonly playButton = viewChild<ElementRef<HTMLElement>>('playButton');
  private readonly addButton = viewChild<ElementRef<HTMLElement>>('addButton');
  private readonly results = viewChild<ElementRef<HTMLElement>>('results');
  private readonly editButtons = viewChildren('editButton', { read: ElementRef<HTMLElement> });

  readonly playHintId = 'play-hint';

  readonly categoryId = signal('');
  readonly expandedCards = signal<ReadonlySet<string>>(new Set());
  readonly isEmpty = computed(() => Object.keys(this.cardsService.cards()).length === 0);
  readonly canPlay = computed(
    () => Object.keys(this.cardsService.cards()).length >= MIN_CARDS_TO_PLAY,
  );

  // Подсказку «почему Play недоступна» показываем только на загруженном списке.
  readonly showPlayHint = computed(
    () => !this.cardsService.isLoading() && !this.cardsService.hasError() && !this.canPlay(),
  );

  // Текст для постоянного live-региона — см. комментарий в шаблоне. Число читаем
  // через untracked: сообщение меняется только со статусом загрузки, иначе каждое
  // add/delete дублировало бы snackbar в скринридере.
  readonly statusMessage = computed(() => {
    if (this.cardsService.isLoading()) return 'Loading cards';
    if (this.cardsService.hasError()) return 'Could not load cards';
    const count = untracked(() => Object.keys(this.cardsService.cards()).length);
    if (!count) return 'No cards yet';
    return count === 1 ? '1 card loaded' : `${count} cards loaded`;
  });

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => (this.destroyed = true));
    // Подписка, а не route.snapshot: при переходе между категориями роутер
    // переиспользует этот же экземпляр компонента, ngOnInit больше не вызовется,
    // и снимок параметров остался бы от прошлой категории.
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('id') ?? '';
      this.categoryId.set(id);
      this.expandedCards.set(new Set());
      this.cardsService.loadCards(id);
    });
  }

  onRetry(): void {
    this.cardsService.loadCards(this.categoryId());
    // Кнопка Retry исчезает при переходе в loading, и фокус ушёл бы в body.
    // Контейнер результата живёт всегда — переносим фокус на него после рендера.
    afterNextRender(() => this.results()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  onAddCard(): void {
    this.openCardDialog().subscribe((result) => {
      // Категорию фиксируем на момент отправки: пока запрос летит, пользователь
      // может уйти в другую, и ответ не должен дописать карточку в чужой список.
      const categoryId = this.categoryId();
      // Без takeUntilDestroyed: отписка от HttpClient обрывает запрос (xhr.abort),
      // и уход со страницы отменял бы уже отправленную запись — карточка не
      // создалась бы, а пользователь не увидел бы ни ошибки, ни успеха.
      // Запись должна доехать; за корректность стора отвечает ownsStore().
      this.cardsService.addCard(categoryId, result).subscribe({
        next: (res) => {
          this.cardsService.addCardToState(categoryId, res.id, {
            title: res.title,
            definition: res.definition,
            notes: res.notes,
          });
          this.notify.success('Card added successfully');
        },
        error: () => {
          this.notify.error('Failed to add card');
        },
      });
    });
  }

  onEditCard(cardId: string, card: Card): void {
    this.openCardDialog(card).subscribe((result) => {
      const categoryId = this.categoryId();
      // Запись не привязываем к времени жизни вида — см. onAddCard.
      this.cardsService.updateCard(categoryId, cardId, result).subscribe({
        next: () => {
          this.cardsService.updateCardInState(categoryId, cardId, result);
          this.notify.success('Card updated successfully');
        },
        error: () => {
          this.notify.error('Failed to update card');
        },
      });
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
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        const categoryId = this.categoryId();
        // Запись не привязываем к времени жизни вида — см. onAddCard.
        this.cardsService.deleteCard(categoryId, cardId).subscribe({
          next: () => {
            const next = neighborId(this.cardIds(), cardId);
            this.cardsService.removeCardFromState(categoryId, cardId);
            this.focusAfterDelete(next);
            this.notify.success('Card deleted successfully');
          },
          error: () => {
            this.notify.error('Failed to delete card');
          },
        });
      });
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
        (edit ?? this.addButton())?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  private openCardDialog(card?: Card) {
    return this.dialog
      .open(AddCardDialog, { width: '90vw', maxWidth: '500px', data: card ?? null })
      .afterClosed()
      .pipe(
        filter((result: Card | undefined): result is Card => !!result),
        takeUntilDestroyed(this.destroyRef),
      );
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
