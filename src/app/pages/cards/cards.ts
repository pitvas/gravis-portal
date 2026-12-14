import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  ElementRef,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { KeyValuePipe } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { filter } from 'rxjs';
import { CardsService, Card } from '../../services/cards';
import { AddCardDialog } from '../../components/add-card-dialog/add-card-dialog';
import { ConfirmDialog } from '../../components/confirm-dialog/confirm-dialog';
import { PlayDialog } from '../../components/play-dialog/play-dialog';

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
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  readonly cardsService = inject(CardsService);

  private readonly playButton = viewChild<ElementRef<HTMLElement>>('playButton');

  readonly categoryId = signal('');
  readonly expandedCards = signal<ReadonlySet<string>>(new Set());
  readonly isEmpty = computed(() => Object.keys(this.cardsService.cards()).length === 0);
  readonly canPlay = computed(
    () => Object.keys(this.cardsService.cards()).length >= MIN_CARDS_TO_PLAY,
  );

  // Текст для постоянного live-региона — см. комментарий в шаблоне.
  readonly statusMessage = computed(() => {
    if (this.cardsService.isLoading()) return 'Loading cards';
    if (this.cardsService.hasError()) return 'Could not load cards';
    const count = Object.keys(this.cardsService.cards()).length;
    return count ? `${count} cards loaded` : 'No cards yet';
  });

  ngOnInit(): void {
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
          this.snackBar.open('Card added successfully', 'Close', { duration: 3000 });
        },
        error: () => {
          this.snackBar.open('Failed to add card', 'Close', { duration: 3000 });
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
          this.snackBar.open('Card updated successfully', 'Close', { duration: 3000 });
        },
        error: () => {
          this.snackBar.open('Failed to update card', 'Close', { duration: 3000 });
        },
      });
    });
  }

  onDeleteCard(cardId: string, title: string): void {
    this.dialog
      .open(ConfirmDialog, {
        width: '90vw',
        maxWidth: '400px',
        data: {
          title: 'Delete Card',
          message: `Are you sure you want to delete "${title}"?`,
        },
      })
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
            this.cardsService.removeCardFromState(categoryId, cardId);
            this.snackBar.open('Card deleted successfully', 'Close', { duration: 3000 });
          },
          error: () => {
            this.snackBar.open('Failed to delete card', 'Close', { duration: 3000 });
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
