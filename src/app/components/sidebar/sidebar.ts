import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { SearchField } from '../search-field/search-field';

interface MenuItem {
  label: string;
  route: string;
}

// Список статичен — сигнал здесь ничего не даёт.
const MENU_ITEMS: readonly MenuItem[] = [{ label: 'Category', route: '/category' }];

@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive, A11yModule, SearchField],
  host: { '(document:keydown.escape)': 'onEscape()' },
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sidebar {
  // Открыт ли drawer на мобилке. На md+ сайдбар всегда статичен и виден.
  readonly open = input(false);
  readonly closed = output<void>();
  // id нужен гамбургеру в header для aria-controls.
  readonly panelId = input('app-sidebar');

  private readonly injector = inject(Injector);
  private readonly closeButton = viewChild<ElementRef<HTMLButtonElement>>('closeButton');

  constructor() {
    // При открытии drawer фокус уходит внутрь (на крестик). Фокусируем после
    // рендера: до него класс visible ещё не применён, а приложение zoneless.
    effect(() => {
      if (this.open()) {
        afterNextRender(() => this.closeButton()?.nativeElement.focus(), {
          injector: this.injector,
        });
      }
    });
  }

  // Клавиатурный эквивалент клика по затемнению. Слушаем document, а не aside:
  // фокус может оказаться вне панели.
  onEscape(): void {
    if (this.open()) this.closed.emit();
  }

  readonly menuItems = MENU_ITEMS;
}
