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
import { MatDialog } from '@angular/material/dialog';
import { RouterOutlet } from '@angular/router';
import { ChangePasswordDialog } from '../change-password-dialog/change-password-dialog';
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
  // Тот самый MatDialog из DIALOG_PROVIDERS этого компонента (инжектор layout-а).
  private readonly dialog = inject(MatDialog);

  constructor() {
    // closeOnNavigation у Material слушает только popstate, а router.navigate (уход на
    // /auth/login при истёкшей сессии) его не вызывает. К тому же MatDialog из
    // DIALOG_PROVIDERS кладёт открытые диалоги в список корневого MatDialog (skipSelf),
    // и собственный ngOnDestroy закрывает пустой список. Поэтому закрываем явно.
    inject(DestroyRef).onDestroy(() => this.dialog.closeAll());

    // Если drawer открыт и окно расширили до md+, сбрасываем состояние: иначе на
    // десктопе останется ловушка фокуса у статичного сайдбара.
    inject(BreakpointObserver)
      .observe(DESKTOP_QUERY)
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((state) => {
        if (state.matches) this.sidebarOpen.set(false);
      });
  }

  // Диалог смены пароля открывается здесь, а не в Header: Header общий с AuthLayout, и код
  // диалога попал бы на страницы входа. Фокус после закрытия — на кнопку-аватар явно: пункт
  // меню, из которого открыли диалог, к тому моменту уже уничтожен.
  openChangePassword(trigger: HTMLElement): void {
    this.dialog.open(ChangePasswordDialog, {
      width: '90vw',
      maxWidth: '400px',
      // Явный селектор вместо 'first-tabbable': не зависит от эвристики «видимых» элементов.
      autoFocus: 'input[name="currentPassword"]',
      restoreFocus: trigger,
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
