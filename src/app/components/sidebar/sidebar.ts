import { Component, input, output, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

interface MenuItem {
  label: string;
  route: string;
}

@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
})
export class Sidebar {
  // Открыт ли drawer на мобилке. На md+ сайдбар всегда статичен и виден.
  open = input(false);
  close = output<void>();

  menuItems = signal<MenuItem[]>([
    { label: 'Category', route: '/category' },
  ]);
}
