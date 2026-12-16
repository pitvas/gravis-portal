# Каркас приложения (app shell)

## Цель
Базовый каркас портала: Angular-приложение с layout (header + sidebar + область контента), палитрой и стилями по дизайн-референсу, на signals и Angular Material + Tailwind 4.

## Пользовательский сценарий
1. Авторизованный пользователь открывает `/` и попадает на `/category`.
2. Видит header, sidebar с пунктом «Category» и область контента.
3. На узком экране (< `md`) sidebar скрыт; кнопка-гамбургер в header открывает его как drawer поверх затемнения; клик по затемнению, крестику, пункту меню или Esc закрывает.
   - Открытый drawer ведёт себя как модальный: фокус уходит на кнопку закрытия, Tab не покидает панель, после закрытия фокус возвращается на гамбургер.
   - Закрытый drawer не фокусируется и не читается скринридером (`invisible`, анимация закрытия доигрывает; при `prefers-reduced-motion` анимации нет).
   - Если открытое drawer-окно расширили до `md+`, состояние сбрасывается.
   - Пока drawer открыт, колонка header + main `inert`: фон не читается скринридером и недоступен для Tab; фокус на гамбургер возвращается после снятия `inert` (после рендера).
   - Анимация выезда (`sidebar.scss`): при открытии `visibility` включается мгновенно (иначе `focus()` в первый кадр игнорируется), при закрытии выключается после анимации (`transition: visibility 0s linear 200ms`).
4. Через аватар в header открывает меню аккаунта (имя, email, «Change password», «Sign out»; в демо состав другой, см. [demo.md](demo.md)). «Change password» открывает диалог смены пароля, см. [auth.md](auth.md). Имя/email в меню — только визуально (`aria-hidden`, внутри `role="menu"` допустимы лишь пункты); скринридер получает их из `aria-label` аватара: «Account menu for {fullName} ({email})».
5. Неавторизованный пользователь видит `AuthLayout`: только header без меню/поиска, карточка формы по центру.

## UI
Референс: ![gravis.png](assets/gravis.png) (дашборд «All In One»: светлый фон, белые карточки с мягкой тенью, фиолетовый акцент, sidebar слева с группой «Main»).

- **Палитра** (`src/styles.scss`, `@theme`): primary фиолетовый `#7c3aed` (шкала 50–900), accent зелёный `#10b981` (`accent-400 #34d399` — hover кнопки Play, `accent-600` не использовать с тёмным текстом: 3.90:1), фон `#f8f8fb`, карточки/sidebar `#ffffff`, текст `#1f2937 / #6b7280 / #6b7280` (primary / secondary / muted), danger/error `#ef4444`, success `#22c55e`; `success-700 #15803d` и `error-700 #b91c1c` — для текста и иконок статуса (контраст AA), 500-е оттенки остаются для фонов, кнопок и конфетти. Material-тема: primary `violet`, tertiary `green`, Roboto.
- **MainLayout** (`components/main-layout`): `flex h-screen`; слева `app-sidebar`, справа колонка `app-header` + ряд `<main>` (`@container`, `overflow-y-auto`, `p-4 md:p-6`, `router-outlet`) | `app-assistant-panel` (оболочка помощника, всегда в DOM; `assistant.md`) и постоянный `role="status"` помощника. Состояние drawer — signal `sidebarOpen`; при пересечении `md` вверх сбрасывается (`BreakpointObserver`), id сайдбара передаётся в header для `aria-controls`.
- **Header** (`components/header`): логотип-иконка (декоративный круг `aria-hidden` с молнией, как в сайдбаре; только `md+`) + название «Gravis». Бренд на `md+` управляется `showDesktopBrand` (по умолчанию `true`): MainLayout передаёт `false` — сайдбар уже содержит логотип, и на десктопе в шапке не остаётся ни круга, ни «Gravis» (на мобильном «Gravis» виден, `md:hidden`); в AuthLayout сайдбара нет, там круг + «Gravis»; гамбургер имеет `aria-expanded` (состояние drawer) и `aria-controls` (id сайдбара); опциональные блоки управляются `input()`: `showMenuButton`, `showSearch`, `showAssistant`, `showUserMenu`. В MainLayout включены все, в AuthLayout — ни один.
- **Sidebar** (`components/sidebar`): заголовок «Main», один пункт `Category` -> `/category` с `routerLinkActive` (+ `aria-current="page"`); кнопка закрытия 36×36; декоративные svg — `aria-hidden`; на `md+` статичный (`w-60`), на мобильном — fixed drawer.
- **AuthLayout** (`components/auth-layout`): header + `main` с центрированным `router-outlet`.
- Кнопка **Add Category** живёт не в layout, а на странице Category (см. [categories.md](categories.md)).
- **Требования к компонентам**: standalone, `ChangeDetectionStrategy.OnPush`, шаблон в отдельном `.html`, стили в `.scss`; состояние и `input()/output()` — на signal API, в шаблоне читаются сигналы; приложение zoneless-совместимо (мутации обычных полей не перерисовывают вид). Страницы и layout-ы грузятся лениво (`loadComponent`), чтобы уложиться в бюджет initial-бандла 500 kB (`angular.json`).
- **Заголовки страниц** (WCAG 2.4.2): у каждого маршрута `title` — «Log in – Gravis», «Create account – Gravis», «Verify your email – Gravis», «Your details – Gravis», «Reset password – Gravis», «Check your email – Gravis», «New password – Gravis», «Categories – Gravis», «Cards – Gravis»; `index.html` `<title>` — «Gravis».
- **Фокус при навигации** (2.4.3, `services/route-focus.ts`, `provideRouteFocus()` в `app.config.ts`): на `NavigationEnd` (кроме первой навигации и смены только query/fragment) после рендера фокус переносится на `h1` внутри `<main>`, а если его нет — на сам `main` (`tabindex="-1"`, без outline при программном фокусе).
- **Фокус-кольцо кнопок Material** (1.4.11/2.4.7, `styles.scss`): `.mat-mdc-button-base:focus-visible` — outline 2px `primary-700`, offset 2px (штатная заливка state layer ~1.2:1 недостаточна).
- **Единое фокус-кольцо** (`styles.scss`): `:where(a, button):focus-visible` — outline 2px `primary-700`, offset 2px для всех остальных ссылок и кнопок (Add Category/Card, Play, ссылки категорий, сайдбар, аватар). Нулевая специфичность через `:where()`: правила компонентов и Material (кольцо флип-карточки Play, `outline: 0` у пунктов mat-menu, правило для `.mat-mdc-button-base`) его перебивают.
- **Уведомления** (`services/notify.ts`, `NotifyService`): `success(message)` — snackbar «Close», 5 с; `error(message)` — без автозакрытия, «Close», `politeness: 'assertive'` (WCAG 2.2.1: ошибка не должна исчезать сама). Все snackbar страниц категорий/карточек и регистрации идут через него.
- **Диалоги модальны для скринридера**: `MAT_DIALOG_DEFAULT_OPTIONS = { ...new MatDialogConfig(), ariaModal: true }` (Material 22 по умолчанию `false`). Провайдеры (вместе с `MatDialog`, который `providedIn: 'root'`) лежат на ленивом `MainLayout` (`main-layout/dialog-providers.ts`), а не в `app.config.ts`: импорт диалога в config раздувает initial-чанк на ~113 kB. Открытые диалоги `MainLayout` закрывает сам, когда уничтожается: `closeOnNavigation` у Material срабатывает только на Back/Forward браузера, и при истёкшей сессии диалог остался бы поверх `/auth/login`.
- Роуты (`app.routes.ts`): `/auth/**` (publicGuard), `/` -> `/category`, `/category`, `/category/:id/cards` (authGuard).

## Контракт API
Сам каркас API не вызывает, кроме `POST /api/auth/refresh` при старте и `POST /api/auth/logout` из меню аккаунта (см. [auth.md](auth.md)).

## Критерии приёмки
- [ ] Авторизованный переход на `/` перенаправляет на `/category`.
- [ ] В sidebar ровно один пункт «Category»; на `/category` и `/category/:id/cards` он подсвечен активным.
- [ ] При ширине < 768 px sidebar скрыт, клик по гамбургеру показывает его и затемнение; клик по затемнению/крестику/пункту или Esc скрывает.
- [ ] Закрытый drawer на < 768 px недоступен для Tab и скринридера (`invisible`); открытый — фокус на кнопке закрытия, Tab не уходит за панель, после закрытия фокус на гамбургере; `aria-expanded` гамбургера отражает состояние.
- [ ] Если drawer открыт и окно расширили до >= 768 px, состояние сбрасывается.
- [ ] Пока drawer открыт, колонка с header и main имеет `inert`.
- [ ] Активный пункт меню имеет `aria-current="page"`.
- [ ] При ширине >= 768 px sidebar виден всегда, гамбургера нет.
- [ ] Меню обычного аккаунта (не демо, см. [demo.md](demo.md)) показывает `firstName lastName`, email, «Change password» и «Sign out»; инициал на аватаре — первая буква `firstName` в верхнем регистре.
- [ ] В AuthLayout нет sidebar, аватара, поиска и уведомлений.
- [ ] Цвета primary/фона/текста берутся из токенов `@theme` (нет хардкода hex в шаблонах страниц).
- [ ] Сессия истекла, пока открыт диалог: после перехода на `/auth/login` ни диалога, ни затемнения на экране нет.
- [ ] У каждого маршрута свой `title`; `<title>` в `index.html` — «Gravis».
- [ ] После навигации (не первой) фокус на `h1` страницы внутри `main`, без `h1` — на `main`.
- [ ] Кнопки Material при фокусе с клавиатуры имеют видимый outline (2px `primary-700`).
- [ ] Остальные ссылки и кнопки (Add Category/Card, Play, ссылки категорий) при фокусе с клавиатуры имеют тот же outline, а флип-карточка Play и пункты mat-menu сохраняют свои стили.
- [ ] Шапка на `md+`: в MainLayout нет круга-логотипа и текста «Gravis» (бренд в сайдбаре), на мобильном — гамбургер + «Gravis»; в AuthLayout круг с молнией + «Gravis» на десктопе, «Gravis» на мобильном.
- [ ] Вместо колокольчика в header кнопка помощника (`aria-label="Assistant"`, в Tab), см. `assistant.md`. Поиск — рабочее поле, см. `search.md`.
- [ ] В меню аккаунта блок с именем и email `aria-hidden`; `aria-label` аватара содержит имя и email.
- [ ] `NotifyService.success` — 5 с; `error` — без `duration`, `assertive`, «Close».
- [ ] Диалоги, открытые со страниц MainLayout, имеют `aria-modal="true"`.
- [ ] Каждый компонент: `OnPush`, `templateUrl`, отдельный `.html`.

## Статус и расхождения
- Реализовано в полном объёме. Исходный `initApp.md` требовал «хедер, сайдбар с одним элементом Category, кнопку Add Category в Main Layout» — кнопка оказалась на странице Category, а не в layout.
- Цвет `text-muted` затемнён с `#9ca3af` до `#6b7280` ради WCAG AA 4.5:1; визуально он теперь совпадает с `text-secondary`.
- **Колокольчик уведомлений** убран: на его месте кнопка помощника (`assistant.md`, «UI», п. 2), открывающая панель справа от `main`. **Поиск** — не заглушка: поле в шапке на `md+` и в drawer на < 768 px, см. `search.md`.
- Дизайн-референс `gravis.png` — дашборд с графиками/таблицей; из него взяты только палитра, сетка layout и стиль карточек.
- Исходная спека лежала как `gravis.png` в корне workspace; копия теперь в `docs/specs/assets/gravis.png`.

## Связанные файлы
Портал: `src/styles.scss`, `services/notify.ts`, `src/app/app.ts`, `app.routes.ts`, `app.config.ts`, `components/{main-layout,header,sidebar,auth-layout}/`.
API: —
