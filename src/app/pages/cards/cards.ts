import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { EMPTY, catchError, concatMap, filter, map, tap } from 'rxjs';
import { CardItem, CardsPage, CardsService, Card } from '../../services/cards';
import { AddCardDialog, AddCardDialogData } from '../../components/add-card-dialog/add-card-dialog';
import { ConfirmDialog, confirmDialogConfig } from '../../components/confirm-dialog/confirm-dialog';
import { Pager } from '../../components/pager/pager';
import { MIN_CARDS_TO_PLAY, PlayDialog } from '../../components/play-dialog/play-dialog';
import { SortBar } from '../../components/sort-bar/sort-bar';
import { NotifyService } from '../../services/notify';
import { SearchService } from '../../services/search';
import { ListPageController } from '../list-page-controller';

// Задержка появления и скрытия тултипа на Play, мс.
const PLAY_HINT_DELAY_MS = 1000;
const PLAY_HINT_TEXT = `Add at least ${MIN_CARDS_TO_PLAY} cards to play`;

@Component({
  selector: 'app-cards',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    SortBar,
    Pager,
  ],
  templateUrl: './cards.html',
  styleUrl: './cards.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Cards {
  private readonly route = inject(ActivatedRoute);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cardsService = inject(CardsService);
  readonly search = inject(SearchService);

  private readonly playButton = viewChild<ElementRef<HTMLElement>>('playButton');
  private readonly addButton = viewChild<ElementRef<HTMLElement>>('addButton');
  private readonly results = viewChild<ElementRef<HTMLElement>>('results');
  private readonly editButtons = viewChildren('editButton', { read: ElementRef<HTMLElement> });

  readonly playHintDelay = PLAY_HINT_DELAY_MS;
  readonly state = this.cardsService.list;
  readonly sort = this.cardsService.sort;

  // Раскрытые заметки сбрасываются при смене категории, страницы, порядка и запроса;
  // перезапрос после операции их не трогает.
  readonly expandedCards = signal<ReadonlySet<string>>(new Set());

  // Цель запроса, адрес, повтор, перезапрос после операций, фокус и live-регион — общие со
  // страницей категорий (list-page-controller.ts).
  readonly list = new ListPageController<CardItem, CardsPage>({
    scope: 'cards',
    noun: { one: 'card', many: 'cards' },
    state: this.cardsService.list,
    sort: this.cardsService.sort,
    // Подписка на paramMap, а не снимок: при переходе между категориями роутер переиспользует
    // этот же экземпляр компонента.
    id$: this.route.paramMap.pipe(map((params) => params.get('id') ?? '')),
    load: (id, request) => this.cardsService.loadPage(id, request),
    changed$: this.cardsService.changed$,
    reset: () => this.cardsService.resetList(),
    onNavigate: () => this.expandedCards.set(new Set()),
    elements: {
      results: () => this.results()?.nativeElement,
      add: () => this.addButton()?.nativeElement,
      rows: () => this.editButtons().map((button) => button.nativeElement),
      edit: (id) =>
        this.editButtons()
          .map((button) => button.nativeElement)
          .find((button) => button.dataset['id'] === id),
    },
  });

  // Play считается по числу карточек категории из последнего ответа (`totalAll`), а не по
  // странице и не по найденному.
  readonly canPlay = computed(() => (this.cardsService.totalAll() ?? 0) >= MIN_CARDS_TO_PLAY);

  // Пустое сообщение: MatTooltip не показывается и не вешает aria-describedby, поэтому
  // скринридер не услышит «добавьте 10» при доступной кнопке или пока число неизвестно.
  readonly playHint = computed(() => {
    const totalAll = this.cardsService.totalAll();
    return totalAll !== null && totalAll < MIN_CARDS_TO_PLAY ? PLAY_HINT_TEXT : '';
  });

  onAddCard(): void {
    // Запись выполняет сам диалог (save) — см. Category.onAddCategory. Категорию фиксируем на
    // момент отправки: пока запрос летит, пользователь может уйти в другую, и страница чужой
    // категории по changed$ не перезапрашивается.
    this.openCardDialog({
      save: (card) =>
        this.cardsService
          .addCard(this.list.id(), card)
          .pipe(tap(() => this.notify.success('Card added successfully'))),
    });
  }

  onEditCard(cardId: string, card: Card): void {
    this.openCardDialog({
      card,
      save: (result) =>
        this.cardsService
          .updateCard(this.list.id(), cardId, result)
          .pipe(tap(() => this.notify.success('Card updated successfully'))),
    });
  }

  onDeleteCard(cardId: string, title: string): void {
    // Категорию фиксируем на момент открытия: ответ может прийти уже на другой странице.
    const categoryId = this.list.id();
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
        // ДО concatMap: см. Category.onDeleteCategory — отправленный DELETE уход со страницы не отменяет.
        takeUntilDestroyed(this.destroyRef),
        concatMap(() => {
          this.list.beforeDelete(cardId);
          return this.cardsService.deleteCard(categoryId, cardId).pipe(
            tap(() => this.notify.success('Card deleted successfully')),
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

  private openCardDialog(data: AddCardDialogData): void {
    this.dialog.open(AddCardDialog, { width: '90vw', maxWidth: '500px', data });
  }

  private openPlayDialog(mode: { reversed: boolean; quiz: boolean }): void {
    // Окно само тянет все карточки категории (страница списка для игры не годится);
    // категорию фиксируем на момент открытия.
    const categoryId = this.list.id();
    this.dialog.open(PlayDialog, {
      width: '90vw',
      maxWidth: '500px',
      data: { load: () => this.cardsService.loadAllCards(categoryId), ...mode },
      // Диалог открывается из mat-menu: «предыдущий активный» элемент (пункт меню)
      // уже уничтожен, поэтому возвращаем фокус на кнопку Play явно.
      restoreFocus: this.playButton()?.nativeElement ?? true,
    });
  }
}
