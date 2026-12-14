# Каркас приложения (app shell)

## Цель
Базовый каркас портала: Angular-приложение с layout (header + sidebar + область контента), палитрой и стилями по дизайн-референсу, на signals и Angular Material + Tailwind 4.

## Пользовательский сценарий
1. Авторизованный пользователь открывает `/` и попадает на `/category`.
2. Видит header, sidebar с пунктом «Category» и область контента.
3. На узком экране (< `md`) sidebar скрыт; кнопка-гамбургер в header открывает его как drawer поверх затемнения; клик по затемнению, крестику или пункту меню закрывает.
4. Через аватар в header открывает меню аккаунта (имя, email, «Sign out»).
5. Неавторизованный пользователь видит `AuthLayout`: только header без меню/поиска, карточка формы по центру.

## UI
Референс: ![gravis.png](assets/gravis.png) (дашборд «All In One»: светлый фон, белые карточки с мягкой тенью, фиолетовый акцент, sidebar слева с группой «Main»).

- **Палитра** (`src/styles.scss`, `@theme`): primary фиолетовый `#7c3aed` (шкала 50–900), accent зелёный `#10b981`, фон `#f8f8fb`, карточки/sidebar `#ffffff`, текст `#1f2937 / #6b7280 / #9ca3af`, danger/error `#ef4444`, success `#22c55e`. Material-тема: primary `violet`, tertiary `green`, Roboto.
- **MainLayout** (`components/main-layout`): `flex h-screen`; слева `app-sidebar`, справа колонка `app-header` + `<main>` (`overflow-y-auto`, `p-4 md:p-6`) с `router-outlet`. Состояние drawer — signal `sidebarOpen`.
- **Header** (`components/header`): логотип-иконка + название «Gravis»; опциональные блоки управляются `input()`: `showMenuButton`, `showSearch`, `showNotifications`, `showUserMenu`. В MainLayout включены все, в AuthLayout — ни один.
- **Sidebar** (`components/sidebar`): заголовок «Main», один пункт `Category` -> `/category` с `routerLinkActive`; на `md+` статичный (`w-60`), на мобильном — fixed drawer.
- **AuthLayout** (`components/auth-layout`): header + `main` с центрированным `router-outlet`.
- Кнопка **Add Category** живёт не в layout, а на странице Category (см. [categories.md](categories.md)).
- **Требования к компонентам**: standalone, `ChangeDetectionStrategy.OnPush`, шаблон в отдельном `.html`, стили в `.scss`; состояние и `input()/output()` — на signal API, в шаблоне читаются сигналы; приложение zoneless-совместимо (мутации обычных полей не перерисовывают вид). Страницы и layout-ы грузятся лениво (`loadComponent`), чтобы уложиться в бюджет initial-бандла 500 kB (`angular.json`).
- Роуты (`app.routes.ts`): `/auth/**` (publicGuard), `/` -> `/category`, `/category`, `/category/:id/cards` (authGuard).

## Контракт API
Сам каркас API не вызывает, кроме `POST /api/auth/refresh` при старте и `POST /api/auth/logout` из меню аккаунта (см. [auth.md](auth.md)).

## Критерии приёмки
- [ ] Авторизованный переход на `/` перенаправляет на `/category`.
- [ ] В sidebar ровно один пункт «Category»; на `/category` и `/category/:id/cards` он подсвечен активным.
- [ ] При ширине < 768 px sidebar скрыт, клик по гамбургеру показывает его и затемнение; клик по затемнению/крестику/пункту скрывает.
- [ ] При ширине >= 768 px sidebar виден всегда, гамбургера нет.
- [ ] Меню аккаунта показывает `firstName lastName`, email и «Sign out»; инициал на аватаре — первая буква `firstName` в верхнем регистре.
- [ ] В AuthLayout нет sidebar, аватара, поиска и уведомлений.
- [ ] Цвета primary/фона/текста берутся из токенов `@theme` (нет хардкода hex в шаблонах страниц).
- [ ] Каждый компонент: `OnPush`, `templateUrl`, отдельный `.html`.

## Статус и расхождения
- Реализовано в полном объёме. Исходный `initApp.md` требовал «хедер, сайдбар с одним элементом Category, кнопку Add Category в Main Layout» — кнопка оказалась на странице Category, а не в layout.
- **Поиск** и **колокольчик уведомлений** в header — декоративные заглушки без логики (`header.html`).
- Дизайн-референс `gravis.png` — дашборд с графиками/таблицей; из него взяты только палитра, сетка layout и стиль карточек.
- Исходная спека лежала как `gravis.png` в корне workspace; копия теперь в `docs/specs/assets/gravis.png`.

## Связанные файлы
Портал: `src/styles.scss`, `src/app/app.ts`, `app.routes.ts`, `app.config.ts`, `components/{main-layout,header,sidebar,auth-layout}/`.
API: —
