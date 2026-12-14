import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BreakpointObserver } from '@angular/cdk/layout';
import { RouterOutlet } from '@angular/router';
import { Header } from '../header/header';
import { Sidebar } from '../sidebar/sidebar';
import { DIALOG_PROVIDERS } from './dialog-providers';

// Совпадает с breakpoint md в Tailwind: с него сайдбар статичен.
const DESKTOP_QUERY = '(min-width: 768px)';

@Component({
  selector: 'app-main-layout',
  imports: [Header, Sidebar, RouterOutlet],
  templateUrl: './main-layout.html',
  styleUrl: './main-layout.scss',
  providers: DIALOG_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MainLayout {
  // Состояние мобильного drawer-сайдбара. На md+ значение игнорируется (сайдбар статичен).
  readonly sidebarOpen = signal(false);
  readonly sidebarId = 'app-sidebar';

  private readonly header = viewChild.required(Header);
  private readonly injector = inject(Injector);

  constructor() {
    // Если drawer открыт и окно расширили до md+, сбрасываем состояние: иначе на
    // десктопе останется ловушка фокуса у статичного сайдбара.
    inject(BreakpointObserver)
      .observe(DESKTOP_QUERY)
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((state) => {
        if (state.matches) this.sidebarOpen.set(false);
      });
  }

  toggleSidebar(): void {
    this.sidebarOpen.update((v) => !v);
  }

  closeSidebar(): void {
    const wasOpen = this.sidebarOpen();
    this.sidebarOpen.set(false);
    // Фокус возвращаем только если drawer был открыт (на md+ closed эмитится и от
    // кликов по пунктам меню — гамбургер там скрыт).
    // Фокус — после рендера: пока колонка с header inert, focus() на гамбургере не работает.
    if (wasOpen) {
      afterNextRender(() => this.header().focusMenuButton(), { injector: this.injector });
    }
  }
}
