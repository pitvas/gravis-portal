import {
  ChangeDetectionStrategy,
  Component,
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
import { Subject, catchError, exhaustMap, map, of } from 'rxjs';
import { AuthService } from '../../services/auth';
import { demoDeletedIn } from '../../services/demo';
import { SearchField } from '../search-field/search-field';

const APP_NAME = 'Gravis';

@Component({
  selector: 'app-header',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, SearchField],
  templateUrl: './header.html',
  styleUrl: './header.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Header {
  private readonly auth = inject(AuthService);
  // Куда уйти после выхода: у «Create account» в демо это шаг регистрации, у остальных — логин.
  private readonly logout$ = new Subject<string>();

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

  // Поиск, помощник и меню аккаунта бессмысленны до логина —
  // в AuthLayout их не показываем.
  readonly showSearch = input(false);
  readonly showAssistant = input(false);
  readonly showUserMenu = input(false);

  // Состояние панели помощника отдаёт MainLayout: Header общий с AuthLayout и сервис панели
  // не импортирует (ничего тяжёлого на страницы входа).
  readonly assistantOpen = input(false);
  readonly assistantUnread = input(false);
  readonly assistantControls = input<string | null>(null);
  readonly assistantToggle = output<void>();
  // Метку нового показываем только при закрытой панели.
  readonly showUnreadMark = computed(() => this.assistantUnread() && !this.assistantOpen());
  private readonly assistantButton = viewChild<ElementRef<HTMLButtonElement>>('assistantButton');

  readonly appName = APP_NAME;
  readonly user = this.auth.currentUser;
  // Демо узнаём по профилю: меню и подпись аватара другие, пароля у демо нет.
  readonly isDemo = computed(() => !!this.user()?.demoExpiresAt);
  readonly initial = computed(() => {
    const u = this.user();
    if (u?.demoExpiresAt) return 'D';
    return u?.firstName?.charAt(0).toUpperCase() ?? '?';
  });
  readonly fullName = computed(() => {
    const u = this.user();
    return u ? `${u.firstName} ${u.lastName}` : '';
  });

  // Email вынесен сюда из меню: блок с именем внутри role="menu" скрыт от AT.
  readonly accountLabel = computed(() => {
    const u = this.user();
    if (u?.demoExpiresAt) return 'Account menu for Demo account';
    return u ? `Account menu for ${this.fullName()} (${u.email})` : 'Account menu';
  });

  // Пункт «Change password» выбран. Диалог открывает MainLayout, а не Header: Header общий
  // с AuthLayout, и импорт диалога утяжелил бы страницы входа. В событии — кнопка-аватар,
  // на которую после закрытия диалога нужно вернуть фокус: пункт меню к тому моменту
  // уничтожен, и фокус упал бы на body.
  readonly changePasswordRequested = output<HTMLElement>();
  private readonly avatarButton = viewChild<ElementRef<HTMLButtonElement>>('avatarButton');
  private changePasswordPending = false;

  readonly isLoggingOut = signal(false);

  // «Deleted in N hours» считается при каждом открытии меню, а не тикает, пока оно открыто: так
  // скринридер, который читает его вместе с первым пунктом, и зрячий видят одно и то же.
  // Material шлёт menuOpened до того, как первый пункт получил фокус (afterNextRender).
  readonly demoLeft = signal('');

  constructor() {
    // Выход — запись: `takeUntilDestroyed` стоит перед `exhaustMap`, поэтому уничтожение Header
    // гасит только новые клики, а уже отправленный POST /logout доходит до конца. Иначе (например,
    // когда interceptor при неудачном refresh сам увёл на /auth/login) запрос оборвался бы, cookie
    // пережила бы «выход», и тихий /refresh при следующем старте молча вернул бы сессию.
    // Ошибку игнорируем: локальная сессия уже очищена в AuthService.logout(), результат тот же.
    this.logout$
      .pipe(
        takeUntilDestroyed(),
        exhaustMap((target) =>
          this.auth.logout().pipe(
            catchError(() => of(null)),
            map(() => target),
          ),
        ),
      )
      // Редирект и после уничтожения Header: полная перезагрузка сбрасывает in-memory сторы
      // прежнего пользователя, а после выхода человек в любом случае должен оказаться на странице
      // входа или регистрации.
      .subscribe((target) => this.redirect(target));
  }

  // После закрытия drawer фокус возвращается на гамбургер, который его открыл.
  focusMenuButton(): void {
    this.menuButton()?.nativeElement.focus();
  }

  // После закрытия панели фокус возвращается на кнопку, которая её открывала.
  focusAssistantButton(): void {
    this.assistantButton()?.nativeElement.focus();
  }

  onChangePassword(): void {
    // Не открываем сразу: при закрытии меню Material сам возвращает фокус на аватар и
    // перебил бы автофокус диалога. Событие уходит из onMenuClosed, когда меню уже закрыто.
    this.changePasswordPending = true;
  }

  onMenuClosed(): void {
    if (!this.changePasswordPending) return;
    this.changePasswordPending = false;
    const avatar = this.avatarButton()?.nativeElement;
    if (!avatar) return;
    // Подписчик меню, возвращающий фокус на аватар, стоит в той же рассылке `closed` после
    // этого обработчика; микрозадача выполняется уже после него.
    queueMicrotask(() => this.changePasswordRequested.emit(avatar));
  }

  onMenuOpened(): void {
    const expiresAt = this.user()?.demoExpiresAt;
    if (expiresAt) this.demoLeft.set(demoDeletedIn(expiresAt, Date.now()));
  }

  // «Sign out» и «Leave demo» ведут на логин, «Create account» в демо — на регистрацию. Для
  // демо это удаление аккаунта; вопроса перед ним нет намеренно (docs/specs/demo.md).
  onLogout(target = '/auth/login'): void {
    if (this.isLoggingOut()) return;
    this.isLoggingOut.set(true);
    this.logout$.next(target);
  }

  // Навигацию делает interceptor только при 401; здесь — явный logout, поэтому ведём на
  // страницу входа или регистрации. Простой full reload — самый надёжный способ
  // сбросить любые in-memory сторы (categories/cards) без лишнего кода. replace, а не
  // href: страница приложения не остаётся в истории, и «Назад» после выхода не
  // возвращает её (страховка для bfcache — services/page-restore.ts).
  private redirect(path: string): void {
    window.location.replace(path);
  }
}
