import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { AuthService } from '../../services/auth';

const APP_NAME = 'Gravis';

@Component({
  selector: 'app-header',
  imports: [MatButtonModule, MatIconModule, MatMenuModule],
  templateUrl: './header.html',
  styleUrl: './header.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Header {
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  // Кнопку-гамбургер показываем только там, где есть сайдбар (MainLayout).
  readonly showMenuButton = input(false);
  readonly menuToggle = output<void>();
  // Состояние drawer и id сайдбара отдаёт MainLayout — для aria-expanded/aria-controls.
  readonly menuExpanded = input(false);
  readonly menuControls = input<string | null>(null);
  private readonly menuButton = viewChild<ElementRef<HTMLButtonElement>>('menuButton');

  // Бренд (круг-молния и «Gravis») на md+: в MainLayout он уже есть в сайдбаре, поэтому там
  // выключаем; в AuthLayout сайдбара нет, и это единственный логотип. На мобильном «Gravis» виден всегда.
  readonly showDesktopBrand = input(true);

  // Поиск, уведомления и меню аккаунта бессмысленны до логина —
  // в AuthLayout их не показываем.
  readonly showSearch = input(false);
  readonly showNotifications = input(false);
  readonly showUserMenu = input(false);

  readonly appName = APP_NAME;
  readonly user = this.auth.currentUser;
  readonly initial = computed(() => {
    const u = this.user();
    return u?.firstName?.charAt(0).toUpperCase() ?? '?';
  });
  readonly fullName = computed(() => {
    const u = this.user();
    return u ? `${u.firstName} ${u.lastName}` : '';
  });

  // Email вынесен сюда из меню: блок с именем внутри role="menu" скрыт от AT.
  readonly accountLabel = computed(() => {
    const u = this.user();
    return u ? `Account menu for ${this.fullName()} (${u.email})` : 'Account menu';
  });

  readonly isLoggingOut = signal(false);

  // После закрытия drawer фокус возвращается на гамбургер, который его открыл.
  focusMenuButton(): void {
    this.menuButton()?.nativeElement.focus();
  }

  onLogout(): void {
    if (this.isLoggingOut()) return;
    this.isLoggingOut.set(true);

    // Ждём ответ сервера: он отзывает refresh-цепочку и гасит cookie. Уходить
    // со страницы раньше нельзя — браузер оборвёт запрос, cookie переживёт
    // «выход», и тихий /refresh при следующем старте молча вернёт сессию.
    // Ошибку игнорируем: локальная сессия уже очищена в AuthService.logout().
    this.auth
      .logout()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.redirectToLogin(),
        error: () => this.redirectToLogin(),
      });
  }

  // Навигацию делает interceptor только при 401; здесь — явный logout, поэтому
  // тоже ведём в /auth/login. Простой full reload — самый надёжный способ
  // сбросить любые in-memory сторы (categories/cards) без лишнего кода.
  private redirectToLogin(): void {
    window.location.href = '/auth/login';
  }
}
