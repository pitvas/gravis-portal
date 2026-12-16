import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatDialog } from '@angular/material/dialog';
import { RouterOutlet } from '@angular/router';
import { map } from 'rxjs';
import { AssistantPanelState } from '../../services/assistant-panel';
import { ASSISTANT_PANEL_ID, AssistantPanel } from '../assistant-panel/assistant-panel';
import { ChangePasswordDialog } from '../change-password-dialog/change-password-dialog';
import { Header } from '../header/header';
import { Sidebar } from '../sidebar/sidebar';
import { DIALOG_PROVIDERS } from './dialog-providers';

// Совпадает с breakpoint md в Tailwind: с него сайдбар статичен.
const DESKTOP_QUERY = '(min-width: 768px)';
// С 1024 (lg) панель помощника стоит в потоке и сдвигает контент; ниже лежит поверх.
const PANEL_SHIFT_QUERY = '(min-width: 1024px)';

@Component({
  selector: 'app-main-layout',
  imports: [Header, Sidebar, RouterOutlet, AssistantPanel],
  templateUrl: './main-layout.html',
  styleUrl: './main-layout.scss',
  // Состояние панели живёт и умирает вместе с layout-ом: после выхода и входа чат начинается заново.
  providers: [...DIALOG_PROVIDERS, AssistantPanelState],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MainLayout {
  // Состояние мобильного drawer-сайдбара. На md+ значение игнорируется (сайдбар статичен).
  readonly sidebarOpen = signal(false);
  readonly sidebarId = 'app-sidebar';
  readonly assistantId = ASSISTANT_PANEL_ID;
  protected readonly assistant = inject(AssistantPanelState);

  // Окно достаточно широкое, чтобы панель стояла рядом с контентом (не модальная).
  protected readonly panelShifts = toSignal(
    inject(BreakpointObserver)
      .observe(PANEL_SHIFT_QUERY)
      .pipe(map((state) => state.matches)),
    { initialValue: false },
  );
  // Панель открыта поверх страницы: фон inert, а в панели ловушка фокуса.
  protected readonly assistantOverlay = computed(
    () => this.assistant.open() && !this.panelShifts(),
  );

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

    // Drawer и панель закрывают друг друга. Кнопка шапки при открытом drawer недоступна (inert),
    // но открыть слой можно и программно, поэтому правило стоит в состоянии, а не в обработчиках.
    effect(() => {
      if (this.assistant.open()) untracked(() => this.sidebarOpen.set(false));
    });
    effect(() => {
      if (this.sidebarOpen()) untracked(() => this.assistant.close());
    });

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

  toggleAssistant(): void {
    if (this.assistant.open()) this.closeAssistant();
    else this.assistant.show();
  }

  // Закрыть можно кнопкой шапки, крестиком, Esc и затемнением. Фокус возвращается на кнопку шапки
  // после рендера: пока фон inert, focus() на ней не работает. Ответ и сохранение не прерываются:
  // чат живёт, пока жив layout.
  closeAssistant(): void {
    const wasOpen = this.assistant.open();
    this.assistant.close();
    if (wasOpen) {
      afterNextRender(() => this.header().focusAssistantButton(), { injector: this.injector });
    }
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
