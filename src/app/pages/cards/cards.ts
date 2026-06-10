import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { KeyValuePipe } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { CardsService, Card } from '../../services/cards';
import { AddCardDialog } from '../../components/add-card-dialog/add-card-dialog';
import { ConfirmDialog } from '../../components/confirm-dialog/confirm-dialog';
import { PlayDialog } from '../../components/play-dialog/play-dialog';

@Component({
  selector: 'app-cards',
  imports: [KeyValuePipe, MatButtonModule, MatIconModule, MatMenuModule],
  templateUrl: './cards.html',
  styleUrl: './cards.scss',
})
export class Cards implements OnInit {
  private route = inject(ActivatedRoute);
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);
  cardsService = inject(CardsService);

  categoryId = signal('');
  expandedCards = signal<Set<string>>(new Set());
  isEmpty = computed(() => Object.keys(this.cardsService.cards()).length === 0);
  canPlay = computed(() => Object.keys(this.cardsService.cards()).length >= 10);

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id') || '';
    this.categoryId.set(id);
    this.cardsService.loadCards(id);
  }

  onAddCard(): void {
    const dialogRef = this.dialog.open(AddCardDialog, {
      width: '90vw',
      maxWidth: '500px',
    });

    dialogRef.afterClosed().subscribe((result: Card | undefined) => {
      if (result) {
        this.cardsService.addCard(this.categoryId(), result);
      }
    });
  }

  onDeleteCard(cardId: string, title: string): void {
    const dialogRef = this.dialog.open(ConfirmDialog, {
      width: '90vw',
      maxWidth: '400px',
      data: {
        title: 'Delete Card',
        message: `Are you sure you want to delete "${title}"?`,
      },
    });

    dialogRef.afterClosed().subscribe((confirmed: boolean) => {
      if (confirmed) {
        this.cardsService.deleteCard(this.categoryId(), cardId).subscribe({
          next: () => {
            this.cardsService.removeCardFromState(cardId);
            this.snackBar.open('Card deleted successfully', 'Close', { duration: 3000 });
          },
          error: () => {
            this.snackBar.open('Failed to delete card', 'Close', { duration: 3000 });
          },
        });
      }
    });
  }

  onEditCard(cardId: string, card: Card): void {
    const dialogRef = this.dialog.open(AddCardDialog, {
      width: '90vw',
      maxWidth: '500px',
      data: card,
    });

    dialogRef.afterClosed().subscribe((result: Card | undefined) => {
      if (result) {
        this.cardsService.updateCard(this.categoryId(), cardId, result).subscribe({
          next: () => {
            this.cardsService.updateCardInState(cardId, result);
            this.snackBar.open('Card updated successfully', 'Close', { duration: 3000 });
          },
          error: () => {
            this.snackBar.open('Failed to update card', 'Close', { duration: 3000 });
          },
        });
      }
    });
  }

  onPlayModeFirst(): void {
    const cards = Object.values(this.cardsService.cards());
    this.dialog.open(PlayDialog, {
      width: '90vw',
      maxWidth: '500px',
      data: { cards, reversed: false, quiz: false },
    });
  }

  onPlayModeSecond(): void {
    const cards = Object.values(this.cardsService.cards());
    this.dialog.open(PlayDialog, {
      width: '90vw',
      maxWidth: '500px',
      data: { cards, reversed: true, quiz: false },
    });
  }

  onPlayModeThird(): void {
    const cards = Object.values(this.cardsService.cards());
    this.dialog.open(PlayDialog, {
      width: '90vw',
      maxWidth: '500px',
      data: { cards, reversed: false, quiz: true },
    });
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
}
