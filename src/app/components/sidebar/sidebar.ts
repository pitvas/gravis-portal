import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

interface MenuItem {
  label: string;
  route: string;
}

// Список статичен — сигнал здесь ничего не даёт.
const MENU_ITEMS: readonly MenuItem[] = [{ label: 'Category', route: '/category' }];

@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sidebar {
  // Открыт ли drawer на мобилке. На md+ сайдбар всегда статичен и виден.
  readonly open = input(false);
  readonly closed = output<void>();

  readonly menuItems = MENU_ITEMS;
}
