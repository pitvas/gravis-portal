# Дизайн-система gravis-portal

Фиксирует **текущий** визуальный стиль портала по коду, а не желаемый. Ссылки вида
`путь:строка` — на файлы репозитория (проверены по коду), часто меняющиеся файлы указаны без строки; «замер» — значение из браузера
(`/auth/login`, 1200 px и 320 px). Главный layout (header, sidebar, категории, карточки,
диалоги) в браузере **не проверялся** (нужен залогиненный пользователь) — он описан по коду и
референсу `docs/specs/assets/gravis.png`; такие места помечены «(код)».

## 1. Назначение и как пользоваться

- Brief для `ui-designer`: новый экран, диалог или компонент проектируется из токенов и
  паттернов ниже; новые шрифты, цвета, радиусы и тени не вводятся. Исключение — визуальная
  переделка по прямой просьбе пользователя (`.claude/agents/ui-designer.md`).
- Ориентир для `portal-developer` (что брать при вёрстке) и `ui-reviewer` (с чем сверять).
- **Правило:** новый паттерн сначала описывается здесь (что, когда, из чего, пример), потом
  кодируется. Раздел UI в спеке фичи ссылается на паттерны отсюда, а не переписывает их.
- UI-правила, уже записанные в спеках (`docs/specs/app-shell.md`, `docs/specs/auth.md`),
  здесь обобщены в паттерны и не дублируются; при расхождении источник правды — спека.
- Пометка «(план)» — паттерн или значение описаны по спеке, ещё не свёрстаны; источник — указанная спека. Пометку снимает координатор, когда код готов. Сейчас: п. 10.14 (загрузка Play).
- Референс `gravis.png` дал только палитру, сетку layout и стиль карточек
  (`docs/specs/app-shell.md:19`). Это дашборд «All In One»; страниц портала в нём нет.

## 2. Основа

| Слой | Что | Где |
|---|---|---|
| Material 3 | тема `mat.theme`: primary `mat.$violet-palette`, tertiary `mat.$green-palette`, typography `Roboto`, density `0`; `color-scheme: light` (тёмной темы нет) | `src/styles.scss:6-15`, `:19` |
| Tailwind 4 | `@use 'tailwindcss'`; свои токены в `@theme` (`--color-*`) | `src/styles.scss:1`, `:112-158` |
| Шрифты | Roboto 300/400/500/600/700 и Material Icons — с Google Fonts (CDN) | `src/index.html:9-15` |
| База | `body`: фон `--mat-sys-surface`, текст `--mat-sys-on-surface`, `font: --mat-sys-body-medium`; `html lang="en"` | `src/styles.scss:18-25`, `src/index.html:2` |

Кто за что (`CLAUDE.md`, «Соглашения»):

| Material | Tailwind |
|---|---|
| диалоги, snackbar, меню, тултипы, `mat-form-field`, кнопки в формах/диалогах/Retry, icon-button, спиннеры | раскладка (flex/grid/gap/padding), контейнеры, кастомные кнопки в шапке страницы (Add Category/Card, Play), строки списка, header/sidebar, текстовые цвета через токены |

Две палитры сосуществуют: Material-цвета (`--mat-sys-*`, primary `#7d00fa` по замеру) и
`@theme`-токены (`primary-500 #7c3aed`) — см. раздел 12.

## 3. Цвет

### 3.1 Токены `@theme` (`src/styles.scss:112-158`)

| Токен (Tailwind-утилита `*-<имя>`) | Hex | Назначение | Где используется |
|---|---|---|---|
| `primary-50` | `#f5f3ff` | подложка обратной стороны флип-карточки | `play-dialog.scss:91` |
| `primary-100` | `#ede9fe` | подложка кнопки помощника, недоступная основная кнопка панели помощника | `header.html` |
| `primary-200` | `#ddd6fe` | рамка карточки Play | `play-dialog.scss:65` |
| `primary-300` | `#c4b5fd` | hover-рамка строки категории | `category.html` |
| `primary-400`, `-800`, `-900` | `#a78bfa` `#4c1d95` `#3b0764` | в шкале, нигде не используются | — |
| `primary-500` | `#7c3aed` | основной акцент: логотип-круг, аватар, кнопки Add, активный пункт sidebar, иконки папок, ссылки «Show Notes» | `header.html:36,93`, `category.html`, `sidebar.scss:2` |
| `primary-600` | `#6d28d9` | hover primary-кнопок и активного пункта | `category.html`, `sidebar.scss:6` |
| `primary-700` | `#5b21b6` | **фокус-кольцо** везде (8.98:1 на белом) | `styles.scss:74,84,100`, `category.html` |
| `accent-500` | `#10b981` | фон кнопки Play (тёмный текст `text-primary`, 5.79:1) | `cards.html` |
| `accent-400` | `#34d399` | hover Play (тёмный текст 7.64:1) | `cards.html`, `styles.scss:126` |
| `accent-600` | `#059669` | не использовать с тёмным текстом (3.90:1, `app-shell.md:21`); нигде не используется | — |
| `bg-main` | `#f8f8fb` | фон страницы и `main`, вложенные плашки (notes, поиск) | `main-layout.html:1`, `auth-layout.html:1`, `cards.html` |
| `bg-card` | `#ffffff` | header, карточки списков, плашки ошибки/пусто | `header.html:2`, `category.html` |
| `sidebar-bg` | `#ffffff` | фон sidebar | `sidebar.html:12` |
| `sidebar-text` | `#6b7280` | неактивный пункт sidebar | `sidebar.html:75` |
| `sidebar-active`, `sidebar-active-text` | `#7c3aed`, `#ffffff` | не используются: активный стиль задан в `sidebar.scss:1-8` (`primary-500`, `#ffffff`, `!important`) | — |
| `text-primary` | `#1f2937` | заголовки, основной текст (14.68:1 на белом) | `category.html`, `header.html:54` |
| `text-secondary` | `#6b7280` | вторичный текст (4.83:1 на белом, 4.56:1 на `bg-main`) | `cards.html` |
| `text-muted` | `#6b7280` | подписи, подсказки, иконки действий (то же значение, что `text-secondary`) | `category.html` |
| `danger-500` | `#ef4444` | hover иконки «Delete» (3.76:1 на белом — только иконка, ≥3:1) | `category.html`, `cards.html` |
| `error-500` | `#ef4444` | не используется (дублирует `danger-500`) | — |
| `error-700` | `#b91c1c` | текст/иконки ошибок: `formError`, `saveError`, Delete, неверный ответ в Play; AA на белом (6.47) и на `bg-red-50` (5.91) | `login.html:53`, `confirm-dialog.scss:5`, `play-dialog.html:22` |
| `success-500` | `#22c55e` | не используется | — |
| `success-700` | `#15803d` | текст/иконки успеха в Play; AA на белом (5.02) и `bg-green-50` (4.79) | `play-dialog.html:18,44` |

Контрасты посчитаны по формуле WCAG 2.x. Явные AA-пары из комментариев кода: Play
`#34d399`+`text-primary` 7.64:1 (`styles.scss:126`); Delete белый на `error-700` 6.47:1
(`confirm-dialog.scss:3`); `error-700`/`success-700` на белом и светлом фоне статуса
(`styles.scss:151,156`).

### 3.2 Цвета Material (`--mat-sys-*`, замер на `/auth/login`)

| Роль | Значение | Где видна |
|---|---|---|
| `--mat-sys-primary` | `#7d00fa`; внутри `app-auth-card` — `primary-500` `#7c3aed` | `mat-flat-button color="primary"`, `mat-button` в диалогах и на страницах списков; на auth — кнопки, «Back», фокус поля |
| `--mat-sys-surface` | `#fef8fc` | `body` (перекрыто `bg-bg-main` на layout-ах) |
| `--mat-sys-on-surface` | `#1d1b1e` | текст полей |
| `--mat-sys-outline` | `#7b757f` | рамка outline-полей |
| `--mat-sys-error` | `#ba1a1a` | `mat-error`, рамка и label невалидного поля |
| фон диалога | тональная поверхность Material, не белая | диалоги |
| disabled-кнопка | контейнер `on-surface` 12 %, текст 38 %; на auth — `primary-100` + `primary-700` (п. 10.4) | `aria-disabled` кнопки диалогов; «Log in» |

### 3.3 Правила применения

- Цвета в шаблонах — через токены `@theme` (утилиты `bg-primary-500`, `text-text-secondary`,
  `text-error-700`); hex в шаблонах страниц не пишем (`app-shell.md`, критерий приёмки).
  Исключение в коде: `#fff` в `confirm-dialog.scss:6-8` и `sidebar.scss:3`, hex-фолбэки в
  `var(--color-*, #…)` в `play-dialog.scss`.
- Текст статуса — только `*-700`; `*-500` — для фонов, кнопок, конфетти (`app-shell.md:21`).
- Статус не только цветом: ошибка — текст, успех/неудача в Play — иконка + текст + `sr-only`
  (`play-dialog.html:44,51-57`).
- Деструктивное действие — `error-700`, а не `color="warn"` (в M3 игнорируется,
  `confirm-dialog.scss:1`). Кнопки красятся CSS-переменными кнопки (`--mat-button-filled-*`).
- Hex-значения Tailwind-палитры вне токенов в шаблонах: `gray-100/200`, `green-50`, `red-50`,
  `black/40` (раздел 12).

## 4. Типографика

Две системы: Material type scale (всё, что рисует Material, плюс `body`) и Tailwind-утилиты
`text-*` (header, sidebar, страницы списков, текст в диалогах).

| Роль | Источник | Размер/вес/высота строки | Где |
|---|---|---|---|
| Базовый текст | `--mat-sys-body-medium` | 400 14/20 | `body` (`styles.scss:22`) |
| Заголовок auth-шага | `auth-card.scss` | 700 28/34, `letter-spacing: -0.01em`, `text-primary`; < 640 px — 24/30 | `<h1>` в `auth-card.html` |
| Подзаголовок auth-шага | `auth-card.scss` | 400 16/24, `text-secondary`; адрес email в нём — 500, `text-primary` | `auth-card.html`, `auth-verify.html` |
| Код подтверждения | переменные `--mat-form-field-container-text-*` | 500 24 px, `letter-spacing: .35em`, `tabular-nums` | `auth-verify.scss` |
| Значение поля | Material | 400 16/24 (замер) | `matInput` |
| Label/hint/`mat-error` | Material | 12/16 (замер error) | поля |
| Текст кнопки Material | `label-large` | 500 14/20 (замер) | `mat-button`/`mat-flat-button` |
| Заголовок диалога | `mat-dialog-title` | Material headline-small (24/32, по токену; в браузере не замерено) | `<h2 mat-dialog-title>` |
| H1 страницы списка | Tailwind | `text-2xl font-semibold text-text-primary` | `category.html`, `cards.html` |
| Бренд в header | Tailwind | `text-xl font-semibold` (замер 600 20/28) | `header.html:54` |
| Бренд в sidebar | Tailwind | `text-lg font-bold` | `sidebar.html:34` |
| Название карточки | Tailwind | `text-base font-bold`, `<h2>` | `cards.html` |
| Название категории | Tailwind | `text-sm font-medium` | `category.html` |
| Описание, пустое/ошибка | Tailwind | `text-sm text-text-secondary` | `cards.html`, `category.html` |
| Подсказки/загрузка | Tailwind | `text-sm text-text-muted` | `category.html` |
| Заметки, «Show Notes» | Tailwind | `text-xs` | `cards.html` |
| Заголовок группы sidebar | Tailwind | `text-xs font-semibold uppercase tracking-wider text-text-muted` («Main») | `sidebar.html:68` |
| Область ошибки формы | Tailwind | `m-0 text-sm text-error-700` | `login.html:53` |
| Цифры результатов Play | Tailwind | `text-3xl font-bold` | `play-dialog.html:18` |
| Слово/definition в Play | Tailwind | `text-2xl font-bold` / `text-lg text-text-secondary` | `play-dialog.html:86,150-153` |

Подгружены веса Roboto 300/400/500/600/700 (`index.html`). Моноширинного и других шрифтов нет. Заголовки в
sentence case (раздел 11).

## 5. Форма и глубина

| Элемент | Радиус | Тень/граница | Источник |
|---|---|---|---|
| Auth-карточка | 16 px | рамка 2 px `primary-200`, `0 4px 12px rgba(0,0,0,.08)` — как карточка Play; под ней края «колоды» (п. 10.1) | `auth-card.scss` |
| Строка категории, карточка слова, плашки ошибки/пусто | `rounded-xl` (12 px) | `shadow-sm` + `border border-gray-200`; категория на hover `border-primary-300` | `category.html`, `cards.html` |
| Блок заметок | `rounded-lg` (8 px) | фон `bg-bg-main`, без рамки | `cards.html` |
| Кнопки Add Category/Card, Play | `rounded-lg` (8 px) | `shadow-sm` | `category.html`, `cards.html` |
| Кнопки Material (flat/text) | pill, 9999 px (замер), высота 40 px | state layer, без тени | Material |
| Кнопки действий auth (filled, outlined) | 8 px, высота 48 px | outlined — рамка 1 px | `auth-card.scss` |
| Icon-кнопки header/sidebar | `rounded-lg` 36×36 (`w-9 h-9`) | — | `header.html:12`, `sidebar.html:40` |
| Логотип-круг 32×32, аватар и кнопка помощника 36×36 | `rounded-full` | — | `header.html` |
| Поле ввода (outline) | 4 px (замер), высота 56 px | рамка `outline` 1 px, при ошибке `error` | Material |
| Диалог | 28 px (`--mat-sys-corner-extra-large`) | M3 level3 | `styles.scss:48` |
| Карточка Play (обе стороны) | 16 px | рамка 2 px `primary-200`, `box-shadow: 0 4px 12px rgba(0,0,0,.08)` | `play-dialog.scss:63-67` |
| Строки ответов Play | `rounded-lg` | фон `bg-green-50`/`bg-red-50` | `play-dialog.html:41-42` |
| Drawer sidebar | — | граница `border-r border-gray-200`; затемнение `bg-black/40`, z-40; панель z-50 | `sidebar.html:4,12` |
| Header | — | `border-b border-gray-200`, фон `bg-card` | `header.html:2` |

Поверхности: страница `bg-bg-main` (`#f8f8fb`); контентные карточки и chrome `bg-bg-card`
(`#ffffff`); диалоги — тональная поверхность Material, не белая. Elevation: у страничных
карточек — `shadow-sm` + рамка; у карточек Play и auth — тень из таблицы; у Material —
свои уровни; другие тени не вводить.

## 6. Отступы и раскладка

| Что | Значение | Источник |
|---|---|---|
| Базовый шаг | Tailwind spacing (4 px) | — |
| `main` | `p-4 md:p-6` (16 → 24 px); `overflow-y-auto`, `tabindex="-1"` | `main-layout.html:17`, `auth-layout.html:4-6` |
| Auth-контейнер | `flex h-dvh overflow-hidden`; `main` — `flex flex-1 min-h-0 items-center-safe justify-center overflow-y-auto`; карточка max 448 px | `auth-layout.html:1-6`, `auth-card.scss` |
| Main-layout | `flex h-screen`: sidebar `w-60` (на `md+` статичный) + колонка `flex-1 overflow-hidden` (header + main) | `main-layout.html:1-5`, `sidebar.html:12` |
| Header | `px-4 md:px-6 py-4`, `flex justify-between`; высота 65 px (десктоп) / 61 px (320 px, замер) | `header.html:2` |
| Шапка страницы списка | `flex flex-wrap items-center justify-between gap-3 mb-6`: H1 слева, кнопки справа; кнопки в `flex flex-wrap gap-3` | `category.html`, `cards.html` |
| Порядок блоков страницы списка | шапка → `Results for "…"` (< 768 px, при запросе) → строка числа и порядка (п. 10.19, `mb-4`) → live-регион → `#results` → переключатель страниц (п. 10.20, `mt-6`); строка и переключатель вне `#results` | `category.html`, `cards.html` |
| Список категорий | `ul.grid gap-3`; строка `px-5 py-4`, `gap-3` | `category.html` |
| Сетка карточек | `gap-4`, карточка `p-5`; число колонок зависит от ширины `main`, а не окна (`@container`): 1, от 480 px — 2, от 736 px — 3 | `cards.html` |
| Auth-карточка | padding 30 px (< 640 px — 22 px) + рамка 2 px; зазор между полями дают subscript-области (20 px); подзаголовок → форма 28 px. Последнее поле перед кнопкой — `dynamic` с зарезервированной «зоной» сообщения (п. 10.1): 32 px от 640 px, 52 px ниже, чтобы карточка не прыгала. Зона у поля пароля над подтверждением — 36 px | `auth-card.scss` |
| Диалоги | ширина `90vw`, `maxWidth` 400 px (категория, confirm) / 500 px (карточка, Play) | `category.ts`, `confirm-dialog.ts:17-18`, `cards.ts` |
| Брейкпоинты | Tailwind: `md` = 768 px (sidebar/drawer, `md:p-6`), `lg` = 1024 px (поиск `lg:w-64`); `DESKTOP_QUERY (min-width: 768px)`. Панель помощника: сдвигает контент от 1024 px, поверх — 640–1023, на всю ширину — < 640. Сетка карточек и ряд номеров `Pager` зависят от ширины `main` (container query), потому что открытая панель отнимает у контента 400 px при том же окне | `main-layout.ts:19`, `cards.html`, `pager.html` |

Поведение на 320 px (замер `/auth/login`): горизонтального скролла нет (`scrollWidth` = 320),
карточка 288 px, `main` `p-4`, поля и основная кнопка 240 px; на verify «Resend in 0:42» и
«Verify» в одной строке. Кнопки шапки списка переносятся (`flex-wrap`); сетка карточек — 1
колонка (код). Поиск скрыт `<md` (`hidden md:block`), гамбургер виден только `<md`.

## 7. Иконки и изображения

- **Material Icons** (шрифтовая лигатура, `<mat-icon>name</mat-icon>`): `folder_open`,
  `edit`, `delete_outline`, `logout`, `play_arrow`, `expand_more/less`, `check_circle`,
  `cancel` (`category.html`, `cards.html`, `header.html:108`,
  `play-dialog.html:45`). Размер по умолчанию Material (24 px); в кнопке Play 18 px
  (`cards.html`), в «Show Notes» `!text-base` (`cards.html`).
- **Inline SVG** (24×24 viewBox, `stroke="currentColor"`, `stroke-width="2"`, round caps,
  `aria-hidden="true"`): молния-логотип, гамбургер, закрыть, речевой пузырь (помощник), поиск, плюс, папка
  sidebar (`header.html:15-28,38-51`, `sidebar.html:19-32,77-90`, `category.html`).
  Размеры `w-4 h-4` (в круге/кнопке с текстом), `w-5 h-5` (самостоятельные).
- Растровых картинок нет; `favicon.ico` в `public/`. Логотип = круг `primary-500` 32×32 с
  белой молнией + текст «Gravis».
- Декоративная иконка — `aria-hidden="true"`; иконка-кнопка — `aria-label` на кнопке
  (`category.html`, `header.html:13`).

## 8. Движение

Движение — только ответ на действие или состояние, везде с `prefers-reduced-motion`.

| Что | Параметры | Reduced motion | Источник |
|---|---|---|---|
| Drawer sidebar | `transform 200ms`; `visibility` включается сразу при открытии, выключается через 200 мс при закрытии | `transition: none` | `sidebar.scss:14-26,38-43` |
| Оверлей «идёт сохранение» | fade-in 150 мс, `ease-out`, задержка 200 мс; клики перехватывает сразу | `animation-duration: 1ms` (задержка остаётся) | `styles.scss:50,53-57` |
| Флип карточки Play | `transform 0.6s`, `rotateY(180deg)`, `perspective 1000px` | `transition: none` | `play-dialog.scss:41,48-50,142-144` |
| «pop-in» результата квиза | 0.4 с `ease-out`, scale 0.5→1.15→1 | `animation: none` | `play-dialog.scss:94-110,146-148` |
| Конфетти | 2 с `ease-out`, 8×8 px | `display: none` | `play-dialog.scss:112-139,150-152` |
| `transition-colors` на hover (кнопки, строки, пункты) | Tailwind по умолчанию | не отключается | `category.html`, `sidebar.html:75` |
| Material (диалог, меню, snackbar, ripple, тултип) | встроенные | на стороне Material | — |
| Прокрутка `main` к началу списка после клика по странице (п. 10.20) | мгновенная (`scrollTop = 0`, без `smooth`) | движения нет | `list-page-controller.ts` |
| Панель помощника поверх (< 1024 px) | `transform 200ms`, `visibility` как у drawer; при сдвиге (≥ 1024) — без анимации, чтобы не перестраивать сетку на каждом кадре; прокрутка чата мгновенная | `transition: none` | `assistant.md`, п. 10.21 |

Таймеры: snackbar успеха 5 с, ошибка — без автозакрытия (`notify.ts:4,14-21`); тултип Play —
показ/скрытие с задержкой 1000 мс (`cards.ts`). Автоанимаций при загрузке страницы нет.

## 9. Фокус и доступность

| Правило | Как принято | Источник |
|---|---|---|
| Фокус-кольцо | `outline: 2px solid primary-700`, `outline-offset: 2px`; кнопки Material (`.mat-mdc-button-base:focus-visible`), остальные `a`/`button` — `:where(a, button):focus-visible` в `@layer base` (нулевая специфичность, перебивается компонентом/утилитой) | `styles.scss:73-76,98-103` |
| Пункты `mat-menu` | то же, `offset: -2px` (панель режет overflow) | `styles.scss:83-86` |
| Исключения | флип-карточка Play и прокручиваемый список ответов — `3px primary-500`, `offset -2/-3px` внутрь; строка категории — кольцо на `::after` по всей строке | `play-dialog.scss:27-35,83-87`, `category.html` |
| Программный фокус | `main` и `main h1[tabindex=-1]` без outline; блоки результата в чате (п. 10.23) — с кольцом по `:focus-visible`: после действия с клавиатуры иначе не видно, где фокус | `styles.scss:107-110`, `assistant-draft-card.html` |
| Фокус после навигации | на `h1` в `main`, иначе на `main`; не при первой навигации и не при смене query/fragment | `route-focus.ts:17-24,40-50` |
| Заголовок страницы | auth: `<h1 tabindex="-1">` в `app-auth-card`, описан номером шага (`aria-describedby`); списки: `<h1>` в шапке страницы; у каждого маршрута `title` «… – Gravis» | `login.html:4`, `app.routes.ts:21,27,33,40,55,60` |
| Невалидная отправка | все поля touched, фокус на первое `input/select/textarea.ng-invalid` формы | `form-focus.ts:4-8` |
| Фокус после страницы и операции | после клика по странице — на `#results`, прокрутка `main` в начало; после удаления — на запись, занявшую место удалённой; спиннер не оставляет фокус в `body`; правила и условия «не красть фокус» — `lists.md`, «Фокус и прокрутка» | `list-page-controller.ts` |
| Retry | фокус на контейнер результата `#results` (`tabindex="-1"`, `outline-none`) | `category.html` |
| Диалоги | `aria-modal="true"` по умолчанию; confirm — `role="alertdialog"` + `ariaDescribedBy`; `disableClose` на время сохранения; Play возвращает фокус на кнопку Play (`restoreFocus`) | `dialog-providers.ts:7,14-17`, `confirm-dialog.ts:19-20`, `add-category-dialog.ts:100,112`, `cards.ts` |
| Drawer | `cdkTrapFocus`, `inert` на фоне, `aria-expanded`/`aria-controls` у гамбургера, закрытый — `visibility: hidden` | `sidebar.html:11`, `main-layout.html:5`, `header.html:10-11` |
| Live-регионы | постоянный пустой `role="status"`, текст меняется внутри: списки (`aria-live="polite"`, `statusMessage`), «Saving…» в диалогах, `announcement` в Play; `role="alert"` — только область ошибки формы/диалога | `category.html`, `add-category-dialog.html:25,30`, `play-dialog.html:5` |
| Accessible names | иконка-кнопка — `aria-label` с объектом: «Edit category {name}», «Delete card {title}», «Toggle navigation menu», «Close menu»; аватар — «Account menu for {fullName} ({email})»; декор — `aria-hidden` | `category.html`, `cards.html`, `header.html:13`, `sidebar.html:41` |
| Счётчик символов | визуальное «6/100» `aria-hidden`, рядом `sr-only` «6 of 100 characters» | `add-category-dialog.html:18-21` |
| Disabled | кнопки действия формы — `disabledInteractive`; Play-кнопка — `aria-disabled` + тултип; стрелки переключателя на краю — `aria-disabled` (п. 10.20). Add Category/Card доступны всегда | `login.html:63-64`, `cards.html`, `pager.html` |
| Зоны нажатия | Material-кнопки 40 px; icon-кнопки header/sidebar 36×36 (`w-9 h-9`); строка категории — вся строка (stretched link) | `header.html:12`, `category.html` |
| Reduced motion | см. раздел 8 | — |

## 10. Паттерны компонентов

### 10.1 Auth-карточка-шаг

**Когда:** шаг на `/auth/*` — одна задача, одна форма. **Состав:** `AuthLayout` (header без меню +
центрированный `main`) → `app-auth-card` (`components/auth-card/`) → подзаголовок и `<form>`
страницы: поля, область ошибки, кнопка действия. Карточка рисует всё, что одинаково на шагах:
строку «Back» + «Step N of 3», `<h1 tabindex="-1">`, место подзаголовка, края колоды и вид
кнопок. Пример: `pages/auth/login/login.html`; правила формы, Enter и ошибок — `auth.md`,
«Общие правила».

```
╭───────────────────────────────╮   карточка 448 px по центру, белая, рамка primary-200
│ ← Back            Step 2 of 3 │   (нет на логине) — п. 10.15
│ Verify your email    (h1, 28) │   700, text-primary
│ Enter the 6-digit code…       │   400 16/24, text-secondary
│ [ 4 8 2 9 1 3               ] │
│ (область ошибки, пустая)      │
│ [Resend in 0:42] [  Verify  ] │   ряд действий — п. 10.16
╰┬─────────────────────────────┬╯
 ╰─────────────────────────────╯    края колоды: по одному на оставшийся шаг
```

**Почему так.** Продукт — колода карточек, поэтому шаг выглядит как карточка Play (та же рамка,
радиус, тень), а оставшиеся шаги — как карточки под ней. Края — единственная декоративная деталь
экрана и несут смысл: 2 → 1 → 0. Других украшений и анимаций нет.

**Место под сообщения.** Высота карточки не меняется, когда появляется ошибка: между последним полем и кнопкой (или ссылкой) резервируется зона на одно сообщение, общая для ошибки поля и ошибки формы — они вместе не видны (форма уходит валидной, правка поля сбрасывает `formError`). Зона `--auth-zone` на `:host` карточки: 32 px от 640 px (одна строка), 52 px ниже (две строки); у поля нового пароля своя 36 px (подсказка или ошибка до двух строк); на логине между полем и областью ошибки стоит ссылка, поэтому зоны две — у поля 32 px, у области `--auth-zone`. Сообщение длиннее зоны растит карточку (без `overflow: hidden`), зазор до соседа не меньше 8 px. Причина: layout центрирует карточку, и любой прирост высоты сдвигал её целиком. Классы (`auth-zone-field`, `auth-zone-own`, `auth-zone-hint`, `auth-form-error`), CSS и высоты по формам — `auth.md`, «Высота карточки и место под сообщения». Касается всех семи шагов `/auth/*`; диалоги не затронуты.

Состояния: default (кнопка действия `aria-disabled`, светло-фиолетовая — форма невалидна);
валидно (заполнена `primary-500`); отправка (`isSubmitting` → снова `aria-disabled`, **визуального
индикатора прогресса нет**); ошибка поля (`mat-error` под полем после `touched`); ошибка
запроса (область формы, п. 10.3). Заголовок — название шага (sentence case), подзаголовок — одна
строка пояснения; в ней допустимы данные (email) и одна ссылка в тексте (логин: «Don't have an
account yet? Create one»). У полей паролей — кнопка показа (п. 10.5). Шаги email и verify общие для
регистрации и сброса пароля (тексты задаёт `data.flow` маршрута), шаг нового пароля —
`reset-password.html` (`docs/specs/password-reset.md`).

### 10.2 Форма с отправкой

Поля и кнопка действия внутри `<form (ngSubmit)>`, кнопка `type="submit"`. Поле —
`mat-form-field appearance="outline" class="w-full"` + `mat-label` + `matInput` с `name`,
`autocomplete`, у email `type="email" spellcheck="false" autocapitalize="none"`
(`login.html:10-21`). Ошибки валидации — `@if (hasError && touched) { <mat-error>… }`
(`login.html:22-27`). Подсказка/счётчик — `mat-hint align="end"` (диалоги). Плейсхолдеры:
`you@example.com`, `123456`; обязательность — `*` от Material. Одна кнопка действия на форму,
запросов — один (`isSubmitting`). Подробности — `auth.md:22-23`.

### 10.3 Область ошибки формы

`<p role="alert" class="m-0 text-sm text-error-700">{{ formError() }}</p>` — **постоянный**
элемент (в диалогах пустой не занимает высоты), стоит последним в форме, сразу над кнопкой действия.
На `/auth/*`: `class="auth-form-error text-error-700"` — пустой он держит зону сообщения
(п. 10.1, `auth.md`), с текстом получает отступ 4 px сверху и 8 px снизу и при необходимости растёт. Текст сбрасывается при новой отправке и
правке любого поля. Только ошибки запроса, относящиеся к форме; ошибка конкретного поля —
`mat-error`. Исключение: неверный код на verify — только `mat-error`, без `role="alert"`
(`auth.md:28`). В диалоге: тот же `<p role="alert">` **вне** прокручиваемого content, над
`mat-dialog-actions`, с `px-6` и `pb-2` только когда текст есть
(`add-category-dialog.html:28-32`). Иконки и фона у области нет, ошибка = текст цвета
`error-700`. Snackbar вместо области — только если после ошибки происходит переход
(`auth.md:25`).

### 10.4 Кнопки действий

| Роль | Компонент | Где |
|---|---|---|
| Primary в диалогах | `mat-flat-button color="primary"` (pill, 40 px) | `add-category-dialog.html` |
| Primary на auth | тот же `mat-flat-button`, вид задаёт `app-auth-card`: 8 px, 48 px, во всю ширину полей; `aria-disabled` — `primary-100` + `primary-700` (7.6:1), не серая | `login.html`, `auth-card.scss` |
| Secondary рядом с primary (auth) | `mat-stroked-button`, 8 px, 48 px, слева от primary (пара «Filter» / «See All» в `gravis.png`) | `auth-verify.html` |
| Secondary под primary (auth) | `mat-stroked-button`, вид тот же, что у secondary рядом с primary; во всю ширину, ниже «or» (п. 10.24) | `login.html`, `demo.md` |
| Secondary | `mat-button` (текстовая) | `add-category-dialog.html:35` |
| Ссылка в тексте (auth) | `<a routerLink>`: `primary-500`, 500, подчёркнута всегда | `login.html` |
| Деструктивная | `mat-flat-button` + класс `.confirm-delete` (токены кнопки, `error-700`) | `confirm-dialog.html:11`, `.scss:4-9` |
| Primary в шапке страницы | Tailwind: `px-4 py-2.5 bg-primary-500 text-white rounded-lg hover:bg-primary-600 text-sm font-medium shadow-sm` + иконка 16 px; доступна всегда, `disabled` нет | `category.html` |
| Accent в шапке страницы | то же на `bg-accent-500 text-text-primary`, hover `accent-400` | `cards.html` |
| Icon-кнопка в строке | `mat-icon-button`, `!text-text-muted`, hover `!text-primary-500` (edit) / `!text-danger-500` (delete) | `category.html` |
| Retry | `mat-flat-button color="primary"` | `category.html` |

- Порядок: вторичная слева, primary справа — в ряду действий auth (п. 10.16) и в
  `mat-dialog-actions align="end"` (Cancel/Close слева; `add-category-dialog.html:34-48`,
  `confirm-dialog.html:9-12`).
- `disabledInteractive` + `[disabled]="invalid || submitting"` на кнопке действия формы:
  выглядит disabled, остаётся в Tab, не теряет фокус (`login.html:63-64`).
- Кнопка диалога вне `<form>` связывается атрибутом `form="…-form"` (`add-card-dialog.html:94`).
- Cancel в диалоге формы блокируется на время сохранения (`[disabled]="isSaving()"`).
- Тексты: действие — глагол: Log in, Send code, Verify, Create account, Add/Save, Cancel, Delete, Retry, Check,
  Close, Back (раздел 11).

### 10.5 Поле пароля

Обычное поле формы (п. 10.2) с `name`, `autocomplete` — `current-password` (login, рядом email с
`autocomplete="username"`) / `new-password` (details и сброс, оба поля; перед ними скрытое поле
`username` с email флоу, чтобы менеджер паролей знал аккаунт) (`login.html:30-47`, `register-details.html`,
`reset-password.html`). Подтверждение пароля — отдельное поле, несовпадение — ошибка группы +
`ErrorStateMatcher` (`confirmPasswordMatcher`, `services/auth-forms.ts`), «Passwords do not
match». Длина — 8–128 code points после NFC, как в API (`passwordLengthValidator`: `'👍'.length`
равно 2, а символ один). Счётчика у паролей нет.

Кнопка показа — компонент `app-password-toggle` (`components/password-toggle/`, его же берёт
диалог смены пароля): `<input matInput [type]="pw.type()">` + `<app-password-toggle matSuffix
#pw="appPasswordToggle" label="Show password">`. Внутри `<button mat-icon-button type="button">`
с **постоянным** именем из `label` и `aria-pressed` (не меняем имя вместе с `aria-pressed`: «Hide
password, pressed» читается как противоречие). Имя уточняется объектом: «Show password
confirmation», «Show current password», «Show new password». Иконка — состояние поля:
`visibility_off` (скрыт) / `visibility` (показан), `mat-icon` декоративен. Каждая кнопка
переключает только своё поле, начальное состояние «скрыт», фокус остаётся на кнопке (клик не
всплывает: иначе контейнер поля Material переводит фокус в input). Вставка разрешена. Подсказка
`mat-hint` «At least 8 characters. A phrase of several words works well.» — только под полем
нового пароля. Поля с длинной подсказкой или ошибкой — `subscriptSizing="dynamic"`: при
`fixed` (по умолчанию) вторая строка выходит за 20 px и налезает на следующий элемент. Если ниже
стоит ещё поле, добавь `mb-4`: иначе вторая строка упирается в его метку. На auth вместо него
`auth-zone-hint mb-3`: у поля нового пароля `min-height` подсказки/ошибки 36 px, и высота карточки
не зависит от того, что показано — подсказка или ошибка.
Отказ политики паролей (`PASSWORD_TOO_COMMON`/`PASSWORD_PERSONAL`) — ошибка поля, а не области формы.

### 10.6 Диалог с формой (add/edit category, card)

Состав: `<h2 mat-dialog-title>` → `<mat-dialog-content class="dialog-form-content">`
(`<form id=… class="flex flex-col gap-2">` с outline-полями; постоянный
`<p role="status" class="sr-only">` «Saving…») → `<p role="alert">` (п. 10.3) →
`<mat-dialog-actions align="end">` (Cancel + primary) → при сохранении оверлей. Ширина `90vw`,
max 400/500 px (раздел 6). Заголовок и подпись кнопки зависят от режима: «Add Category» /
«Edit Category», «Add»/«Save» (`add-category-dialog.html:1,46`).

- Класс `dialog-form-content`: верхний padding 8 px, чтобы плавающий label первого поля не
  обрезался (`styles.scss:27-35`).
- Оверлей «идёт сохранение» `.dialog-saving-overlay`: `position:absolute; inset:0`,
  фон `surface` 70 %, скругление как у диалога, по центру `mat-progress-spinner` 40 px
  `aria-hidden`; видим через 200 мс (fade 150 мс); клики перехватывает сразу
  (`styles.scss:41-66`, `add-category-dialog.html:50-56`). Хост диалога — `position: relative`.
- Низкий экран (640×360, телефон в альбомной ориентации): хост — flex-колонка с
  `max-height: 100dvh`, поэтому сжимается и прокручивается только content, а заголовок, область
  ошибки и кнопки всегда на экране. Одного `65vh` у content (Material) мало: с ошибкой кнопки
  уходили за край.
- Во время сохранения: поля `readonly` (не `disabled`), `disableClose = true`, Cancel disabled,
  primary `aria-disabled`; после ошибки — снова доступно, текст в области ошибки
  (`add-category-dialog.ts:97-115`).
- Ограничения: имя ≤ 100, title ≤ 100, definition ≤ 500, notes ≤ 500, notes — «(optional)» в
  label (`add-category-dialog.ts:23`, `add-card-dialog.ts:23`, `add-card-dialog.html:58`).
- Диалог смены пароля (`change-password-dialog/`; `docs/specs/auth.md`, «Смена пароля: меню и
  диалог») — тот же паттерн: три поля пароля (п. 10.5), «Cancel» + «Change». У поля нового пароля
  `subscriptSizing="dynamic"` и `mb-2`: вместе с `gap-2` формы те же 16 px, что на auth-карточке.
- Диалог из пункта меню открываем после закрытия меню (событие `closed`) и с явным `restoreFocus`:
  `mat-menu` сам возвращает фокус на кнопку и перебил бы автофокус диалога, а пункт меню к закрытию
  диалога уже уничтожен.
- Ошибки в диалоге показываются сразу (без `touched`): `@if hasError`
  (`add-category-dialog.html:8-16`), в отличие от auth.

### 10.7 Confirm-диалог (удаление)

`<h2 mat-dialog-title>` + `<mat-dialog-content><p class="text-text-secondary text-sm …">` +
`mat-dialog-actions align="end"`: `mat-button` Cancel (`[mat-dialog-close]="false"`) +
`mat-flat-button.confirm-delete` Delete. Конфиг общий — `confirmDialogConfig()` (`width 90vw`,
max 400 px, `role="alertdialog"`, `ariaDescribedBy`) (`confirm-dialog.ts:14-22`).
Заголовок «Delete {Category|Card}»; текст — `Are you sure you want to delete "{name}"?`
(+ «All cards in this category will also be deleted.» для категории)
(`category.ts`, `cards.ts`). После подтверждения — snackbar «… deleted
successfully» или snackbar-ошибка «Failed to delete …». Длинные имена — `break-words
[overflow-wrap:anywhere]` (`confirm-dialog.html:4`).

### 10.8 Snackbar

Только через `NotifyService` (`notify.ts`): `success(msg)` — действие «Close», 5 с;
`error(msg)` — «Close», без автозакрытия, `politeness: 'assertive'`. Стиль — штатный
Material (своих стилей нет, успех и ошибка визуально не различаются — по коду). Когда:
подтверждение завершённого действия, после которого экран меняется или закрывается диалог
(«Category added successfully»), и ошибка, после которой есть переход или диалога нет
(«Failed to delete category»). Ошибку, после которой пользователь остаётся в форме, —
в область ошибки (10.3), не в snackbar.

### 10.9 Меню аватара и меню Play

Аватар: `<button>` 36×36 `rounded-full bg-primary-500`, белая первая буква `firstName`
(`text-sm font-semibold`), `matMenuTriggerFor`, `aria-label` с именем и email
(`header.html:90-97`). `mat-menu`: визуальный блок «Имя / email» (`aria-hidden`,
`px-4 py-2 border-b border-gray-200`, `text-sm font-semibold` / `text-xs`, цвет email
`--mat-sys-on-surface-variant`: `text-muted` на фоне панели даёт 4.15:1) и
пункты `mat-menu-item` с `mat-icon` + текст: «lock» + «Change password» (диалог смены пароля,
п. 10.6) и «logout» + «Sign out» (`header.html`). (План) **Вариант для демо** (`demo.md`, «Меню аватара в демо»): если в профиле есть `demoExpiresAt`, блок показывает «Demo account» (`text-sm font-semibold`) и «Deleted in N hours» (`text-xs`, тот же цвет, что у email), пункты — «person_add» + «Create account», «logout» + «Leave demo» (вместо «Change password» и «Sign out»); буква на аватаре «D», `aria-label` «Account menu for Demo account». Блок остаётся `aria-hidden`: скринридер получает его через `aria-describedby` первого пункта (на заголовок и срок), а не через имя аватара, потому что срок считается при открытии. Выбор пункта сразу запускает выход, без вопроса. Меню Play: три `mat-menu-item` «Mode First/Second/Third» (`cards.html`). Фокус-кольцо
пунктов — `styles.scss:83-86`.

### 10.10 Список и сетка

- На странице списка 12 записей (`limit` по умолчанию), под списком — переключатель (п. 10.20), над ним — строка числа и порядка (п. 10.19).
- **Список категорий** (`category.html`): `<ul role="list" class="grid gap-3 list-none
  p-0 m-0">`; строка `li.relative.flex.items-center.gap-3 bg-bg-card rounded-xl shadow-sm
  border border-gray-200 px-5 py-4 hover:border-primary-300`: ссылка-«растянутая» (`::after`
  на всю строку, кольцо на ней) с иконкой `folder_open` (`text-primary-500`) и названием; рядом
  две `mat-icon-button` (edit/delete) с `relative z-10`. Кнопки — соседи ссылки, не потомки.
- **Сетка карточек** (`cards.html`): `ul.grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3
  gap-4`; `li.min-w-0 bg-bg-card rounded-xl shadow-sm border p-5 flex flex-col relative`:
  `<h2>` (с `pr-20` под кнопки), описание `flex-1`, кнопки edit/delete — `!absolute`
  `top-2 right-12/right-2` (в DOM после текста), необязательный блок заметок (`border-t
  border-gray-100 pt-3`; кнопка «Show/Hide Notes» с `aria-expanded`/`aria-controls`, блок
  всегда в DOM с `hidden`).
- Длинный текст: `break-words [overflow-wrap:anywhere]`, `min-w-0`.
- Рамка и тень списков — единый набор: `bg-bg-card rounded-xl shadow-sm border border-gray-200`.

### 10.11 Загрузка, пустое состояние, ошибка загрузки (`LoadStatus`)

`LoadStatus = idle | loading | loaded | error` (`load-status.ts:7`). Страница списка:
шапка (H1 + кнопки) → постоянный `sr-only` `role="status"` (`statusMessage`) → контейнер
`#results` (`tabindex="-1"`), внутри ровно одно из:

| Состояние | Разметка | Текст |
|---|---|---|
| loading | `flex flex-col items-center gap-3 py-16`: `mat-spinner` 40 px `aria-hidden` + `text-sm text-text-muted` | «Loading categories…» / «Loading cards…» |
| error | плашка (`bg-bg-card rounded-xl shadow-sm border p-6 flex flex-col gap-3`): текст `text-sm text-text-secondary` + `mat-flat-button` Retry | «Couldn't load categories. Check your connection and try again.» |
| empty | та же плашка, только текст с призывом к действию | `No categories yet. Click "Add Category" to create one.` |
| loaded | список / сетка | — |

Add Category и Add Card доступны всегда, в том числе при `loading` и `error`. Play недоступна, пока
карточек меньше 10 (`MIN_CARDS_TO_PLAY`; считается по `totalAll` ответа), причина — в тултипе
«Add at least 10 cards to play» (`cards.ts`, `cards.html`). Текст `statusMessage` для скринридера:
«Loading cards», «Could not load cards», «No cards yet», «N cards loaded» (`list-page-controller.ts`).

**Страницы.** Строка числа и порядка и переключатель стоят вне `#results` и переживают
состояния: `loading` с прежним списком до 200 мс, затем спиннер (как в поиске), строка и переключатель
остаются на месте, `<select>` не блокируется. Первая загрузка — спиннер сразу, без строки и переключателя.
В `statusMessage` число — общее `total`, при нескольких страницах `N cards loaded, page 3 of 9`; смена
страницы и очистка поиска — «Loading cards», смена порядка — «Sorting cards»; перезапрос после
добавления, правки и удаления очищает регион и ничего не объявляет, кроме ошибки. Таблица состояний — `lists.md`. Страница с формой (auth) в этом паттерне не участвует.

### 10.12 Header

`<header class="flex items-center justify-between bg-bg-card px-4 md:px-6 py-4 border-b
border-gray-200">`: слева — гамбургер (`<md`, 36×36, `aria-label="Toggle navigation menu"`),
логотип-круг (`md+`, 32×32, декор) и «Gravis»; справа — поиск (`md+`, п. 10.18), кнопка помощника
(п. 10.21), аватар с меню. Блоки включаются `input()`: `showMenuButton`, `showDesktopBrand`,
`showSearch`, `showAssistant`, `showUserMenu`. AuthLayout: ни одного опционального блока,
круг + «Gravis» на десктопе, «Gravis» на мобильном. MainLayout: все блоки, на `md+` бренд
скрыт (он в sidebar). См. `app-shell.md:23`; `header.html:1-114`.

### 10.13 Sidebar

`<aside>` `w-60`, `bg-sidebar-bg border-r border-gray-200 py-6`: блок логотипа (`px-6 mb-8`,
круг 32×32 + «Gravis» `text-lg font-bold`, кнопка закрытия `<md`), `<nav class="flex-1 px-3">`
с заголовком группы «Main» и пунктами. Пункт: `flex items-center gap-3 px-3 py-2.5
rounded-lg mb-1 text-sidebar-text hover:bg-gray-100`, иконка 20 px + `text-sm
font-medium`; активный (`routerLinkActive="active-link"`, `ariaCurrentWhenActive="page"`) —
фон `primary-500`, белый текст, hover `primary-600` (`sidebar.scss:1-8`). `<md` — fixed
drawer с затемнением (раздел 8-9), `md+` — статичный. Пункт сейчас один — «Category».
`sidebar.html:1-95`.

### 10.14 Play-диалог (кратко)

Диалог `mat-dialog` с 3D-флип-карточкой (3:1, рамка 2 px `primary-200`), режимами флип/квиз,
результатами со строками `bg-green-50`/`bg-red-50`, конфетти. Полная спека — `play-mode.md`;
токены и анимации — разделы 3, 5, 8. Особенность: `mat-dialog-actions` с `justify-between` —
«Close» слева, навигация справа (`play-dialog.html:165-194`). (План) Окно открывается сразу после выбора
режима и само грузит все карточки: тело — спиннер 40 px и `Loading cards…` (через 200 мс), текст ошибки
с «Retry» справа в actions, сообщение «мало карточек»; тело `min-h-60`, окно не прыгает. `play-mode.md`,
«Загрузка набора».

### 10.15 «Back» и номер шага

**Когда:** каждый шаг `/auth/*`, кроме логина (регистрация: email, verify, details; сброс:
email, verify, password). **Состав:** первая строка карточки, над заголовком: слева `<button
mat-button type="button">` с `<mat-icon>arrow_back</mat-icon>` и подписью «Back» (стрелка на одной
вертикали с заголовком), справа «Step N of 3» (14 px, `text-secondary`). Рисует `app-auth-card` по
входу `step`, нажатие отдаёт событием `back`. Куда ведёт — таблицы «Назад» в `auth.md` и
`password-reset.md`; кнопка, а не ссылка, потому что шаг назад сбрасывает состояние флоу. Во время
запроса — `aria-disabled` (`disabledInteractive`, вход `busy`).

**Почему не в ряду кнопок:** вместе с «Resend code» и «Verify» три кнопки на 320 px не помещаются
(внутри карточки 240 px), а возврат — навигация, а не завершение шага. В DOM «Back» стоит до `h1`:
фокус после перехода уходит на заголовок, и Tab сразу ведёт в поле, а не в «Back».

### 10.16 Ряд действий и ссылка под полем

**Ряд действий** — последний в форме, левый и правый края совпадают с полями. Одна кнопка — во всю
ширину; две (verify) — вторичная слева своей ширины, primary занимает остаток, зазор 12 px. На
320 px ряд не переносится.

**Ссылка под полем** («Forgot password?») — для действия, которое относится к полю выше, а не к
форме: текстовая ссылка 14 px справа, по краю поля, зона нажатия не ниже 24 px. Область ошибки формы
стоит ниже неё, сразу над рядом действий. Отступ над ссылкой даёт зона поля выше (32 px), снизу `mb-2`:
пустота между ссылкой и кнопкой остаётся в зоне ошибки формы.

### 10.17 «Resend code» с обратным отсчётом

Вторичная кнопка ряда действий (п. 10.16), слева от «Verify», с состояниями «Resend code» → «Sending…» → «Resend in m:ss»
(60 с) → «Resend code». Кнопка `disabledInteractive`: в кулдауне и при отправке выглядит
disabled, остаётся в Tab-порядке и **не теряет фокус**. Ширина постоянная, цифры — `tabular-nums`:
ряд не прыгает при смене подписей. Цвет подписи отсчёта — `text-secondary` (4.83:1), а не цвет
неактивной кнопки Material (2.33:1): это единственное место, где видно оставшееся время. Видимая
подпись отсчёта `aria-hidden`, рядом `sr-only` «Resend code» — имя не «тикает» каждую секунду;
скринридер получает только «Code sent» и «You can request a new code now» из постоянного
пустого `<p role="status" class="sr-only">` (п. 9, live-регионы), регион очищается перед
повторной записью (пауза 100 мс). Отсчёт — от метки окончания в `AuthFlowService`, переживает
уход со страницы; таймер (`services/countdown.ts`) ставится на ближайшую смену секунды и
снимается вместе с компонентом, «Sending…» тоже `aria-hidden` с тем же `sr-only` именем.
Движения нет: обновление текста — не анимация. Состояния и тексты — `docs/specs/auth.md`, «Resend code».

### 10.18 Поле поиска

**Когда:** фильтр списка на странице (`docs/specs/search.md`, раздел UI). **Состав:** один компонент
`SearchField`: `type="search"`, 16 px, высота 40 px в шапке (`md+`, лупа внутри слева) и 44 px в
drawer (< 768 px, справа кнопка Search 44×44, иконка без текста, вид как у кнопок Add); внутри
справа крестик «Clear search» (32/36 px), виден только при тексте, родной крестик браузера скрыт.
Рамка `border-text-muted` (было `gray-200`, 1.24:1 → 4.83:1: граница поля должна быть 3:1), подсказка
`text-muted` (4.56:1 на `bg-main`), фокус — кольцо `primary-700` 2 px offset 2 (вместо
`focus:outline-none`). Имя поля и подсказка — «Search categories» / «Search cards»; поле не
блокируется во время загрузки. Под шапкой страницы на < 768 px при активном запросе — строка
`Results for "{query}"` + `mat-button` «Clear»; результат без совпадений — плашка п. 10.11 с
`No … match "{query}"`. Фокус и live-регион — в спеке поиска.
Поиск начинается с двух символов; на Enter (шапка) или Enter/Search (drawer) при одном символе запрос не уходит, а
пользователь получает «Enter at least 2 characters»: в шапке — родной пузырь браузера
(`setCustomValidity` + `reportValidity`, места под строку нет), в drawer — постоянный
`<p role="alert" class="basis-full m-0 text-sm text-error-700 not-empty:mt-2">` под рядом «поле + Search», у поля
`aria-invalid` и рамка `border-error-700` (6.5:1; `focus:border-primary-700` на это время снимается, иначе он её перекроет), меню остаётся открытым, фокус в поле. Пока набирается первый
символ, ничего не показывается. Новых компонентов нет (`search.md`, «Один символ при Enter и Search»).

### 10.19 Строка числа и порядка

**Когда:** над списком с порядком и страницами (`/category`, `/category/:id/cards`; `lists.md`, раздел UI).
**Состав:** `flex flex-wrap items-center justify-between gap-x-3 gap-y-2 mb-4 min-h-11 md:min-h-10`. Слева число
(`text-sm text-text-secondary tabular-nums`: `57 cards`, `1 category`; при поиске `7 found`), справа
`<label for>` «Sort by» (`text-sm text-text-secondary`) и нативный `<select>` «Newest first» / «A–Z» / «Z–A».
Выбор — как поле поиска (п. 10.18): `h-11 md:h-10 rounded-lg bg-bg-main border border-text-muted text-base
text-text-primary pl-3 pr-9 appearance-none`, шеврон-`svg` 16 px `text-text-muted` поверх, фокус — кольцо
`primary-700` (п. 9). Строки нет, пока `total` не приходил или он 0; выбора нет при `total` < 2; `<select>`
не блокируется и не удаляется во время загрузки — фокус на нём переживает смену порядка, высота строки
постоянна. На 320 px строка с `1234 cards` и «Sort by» помещается (≈ 270 из 288 px), поэтому при поиске
число короткое («N found»). При крупном шрифте блок «Sort by» переносится, `<select>` сжимается до ширины экрана. Нового цвета, радиуса и тени нет.

### 10.20 Переключатель страниц

**Когда:** под списком, если страниц больше одной. Не `MatPaginator`: свой компонент `Pager`. **Состав:**
`<nav aria-label="Pagination">` и два ряда (CSS-переключение по ширине `main`, container query). От 480 px: `‹ номера ›` — `<button
type="button">` `h-10 min-w-10 rounded-lg border`, номер «Page N», текущий — `aria-current="page"`,
`bg-primary-500 text-white font-semibold` (5.70:1, как кнопки Add), остальные `bg-bg-card border-gray-200
text-text-primary hover:bg-gray-100`. Номера — не более 7 слотов (`1 2 3 4 5 … 9`, `1 … 4 5 6 … 9`,
`1 … 5 6 7 8 9`): ширина ряда не прыгает, многоточие (`aria-hidden`) скрывает минимум две страницы. Уже
480 px: `‹ 3 of 9 ›`, стрелки 44×44. Стрелки на краю — `aria-disabled` (`opacity-50` на иконке, а не на
кнопке: иначе бледнеет и кольцо фокуса; без hover), остаются в Tab. Кнопки, а не ссылки: при поиске страница в адрес не попадает. В `forced-colors` текущая страница —
`Highlight`/`HighlightText` с `forced-color-adjust: none`: иначе браузер кладёт под цифру свою подложку, и
она сливается с текстом. Правила номеров, состояния и фокус — `lists.md`.

### 10.21 Панель помощника

**Когда:** вторичная область справа, которая живёт рядом со страницей и не блокирует её (чат помощника, `assistant.md`). **Состав:** оболочка в `MainLayout` (всегда в DOM, `id` для `aria-controls`) → шапка панели (`h2` «Assistant», «New chat», закрытие 36×36) → список сообщений (`flex-1 overflow-y-auto`, `bg-bg-main`) → нижняя зона (`bg-bg-card`, `border-t`): поле и строка о данных. Рамка, отступы и кольцо фокуса поля — на обёртке, у `textarea` своих отступов нет: cdk autosize считает высоту строки по самому полю. Содержимое — лениво подгружаемый чанк; пока он грузится, оболочка показывает спиннер (п. 10.11).

Режимы по ширине окна: `>= 1024` — ряд `main | панель 400 px`, панель под шапкой, не модальная, `main` — контейнер для container queries; `640–1023` — `fixed` справа 400 px поверх с затемнением (как drawer, п. 9), фон `inert`, `cdkTrapFocus`, `aria-modal="true"`; `< 640` — на всю ширину. Кнопка в шапке: 36×36 `rounded-full`, закрыта — `bg-primary-100 text-primary-500` (4.80:1), открыта — `bg-primary-500 text-white`, метка нового — точка `bg-primary-700 ring-2 ring-white` с sr-only описанием; в `forced-colors` фон точки сбрасывается, поэтому у неё системный цвет. Кнопки панели — Material, `--mat-sys-primary` = `primary-500` (как на auth). Закрытая панель — `visibility: hidden`. Размеры, макеты и фокус — `assistant.md`, «UI».

### 10.22 Сообщения чата

Пользователь — `bg-primary-500 text-white rounded-xl`, справа, до 85 % ширины; прозрачная рамка 1 px, чтобы в `forced-colors` пузырь остался виден. Помощник — белая карточка `bg-bg-card rounded-xl border border-gray-200 shadow-sm`, как строка списка, на всю ширину. `text-sm`, перенос `break-words [overflow-wrap:anywhere]`, текст без markdown (`pre-line`, строки `1. …` — `<ol>`). Ожидание — спиннер 16 px + «Thinking…» (не точки и не шиммер). Остановлено — строка `text-xs text-text-secondary`. Список сообщений не live-регион: объявления идут в один постоянный `role="status"`; ошибки — `role="alert"` на вставленном элементе (иконка `error` + `text-error-700`). Прокрутка — только мгновенная, к низу, пока пользователь сам не прокрутил вверх (тогда «Jump to latest»).

### 10.23 Черновик карточек

Блок внутри чата для результата, который пользователь подтверждает кнопкой: белая карточка (как 10.22) с заголовком `h3` «N cards for "name"», строками `title / definition / Notes: …` (`border-t border-gray-100`, кнопка «Remove card {title}» 36×36 справа), внизу Cancel (`mat-button`, слева) и Create (`mat-flat-button`, справа). Больше 10 строк — показаны 10, остальные за «Show all N cards» (`aria-expanded`). Итоги заменяют блок целиком: «N cards added to {name}» (`check_circle` `success-700` + ссылка), «Draft cancelled», «This category no longer exists…», «Replaced by a newer draft». Первые три получают фокус, если он был в черновике или нигде, и тогда отдельно не объявляются; если фокус в другом месте, он остаётся там, а итог объявляет live-регион. Ошибка сохранения — внутри блока, Create становится «Retry». Не путать с диалогом формы (10.6): здесь нет полей, а подтверждение живёт в потоке.

### 10.24 Альтернативное действие под основным

**Когда:** на шаге auth есть второй путь вперёд, равный по смыслу, но не относящийся к форме (сейчас: «Try the demo» под «Log in», `specs/demo.md`). Не для «Back» (п. 10.15) и не для ссылок на соседние шаги (п. 10.16). **Состав**, вне `<form>`, под основным рядом действий:

```
[            Log in               ]   primary (внутри формы)
        20 px
─────────────── or ───────────────  flex items-center gap-3; линии border-t flex-1 border-gray-200
        16 px
[         Try the demo            ]  mat-stroked-button, type="button", 48 px, w-full
No sign-up needed. …                 mt-2, text-sm text-text-secondary, min-h-10
```

- «or» — `text-sm text-text-secondary` (4.83:1), обычный текст; линии (граница, не фон: в `forced-colors` фон пропадает) `aria-hidden`, декоративны. Заглавных букв и украшений нет.
- Кнопка на `type="button"`, не в форме: Enter в полях её не вызывает, ошибки полей от неё не появляются. Пока идёт запрос любого из двух действий, обе `disabledInteractive` (п. 10.4); фокус остаётся на нажатой. Спиннер 18 px слева в кнопке появляется через 200 мс (fade 150 мс, при `prefers-reduced-motion` 1 мс), при запросе скринридеру — `sr-only` статус.
- Подпись связана с кнопкой `aria-describedby`. Под ней один слот на две надписи: подпись или ошибка действия (`<p role="alert" class="text-error-700">`, постоянный элемент, п. 10.3). При ошибке подпись убирается, слот `min-h-10` (две строки) держит высоту, карточка не прыгает (п. 10.1). После показа ошибки слот прокручивается в видимую область (`scrollIntoView({ block: 'nearest' })`, без плавности, фокус остаётся на кнопке); `main` в `AuthLayout` имеет `scroll-pb-20`, чтобы слот и сфокусированный элемент не оказались под snackbar.
- Ошибка действия не уходит в область формы выше: та относится ко входу, стоит над основной кнопкой и сбрасывается правкой полей.

Пример: `pages/auth/login/login.html` (после реализации), `docs/specs/demo.md`, «Страница входа».

## 11. Тексты интерфейса

| Что | Факт | Примеры |
|---|---|---|
| Язык | английский | — |
| Заголовки auth-шагов, подзаголовки, labels, ошибки полей | sentence case | «Log in to Gravis», «Verify your email», «First name», «Enter a valid email address» |
| Заголовки страниц списков, диалогов, кнопки в шапке страницы, пункты меню Play | Title Case | «Categories», «Add Category», «Edit Card», «Delete Category», «Mode First», «Show Notes» |
| Кнопки форм | действие, которое произойдёт, sentence case | «Log in», «Send code», «Verify», «Create account», «Save», «Cancel», «Delete», «Retry», «Check», «Close», «Back» |
| Подзаголовок шага | одно предложение, без точки | «Enter your email and we'll send you a code», «Add your name and choose a password» |
| Ошибки полей | `{Поле} is required`; формат — «Enter a valid email address»; ограничения — «Max 50 characters», «Password must be at least 8 characters», «Passwords do not match», «Code is incorrect or expired» | `login.html:23-40` |
| Ошибка формы (запрос) | «Failed to {действие}» или `err.error.error` с сервера; для входа «Invalid email or password» | «Failed to send verification code», «Failed to create account» |
| Ошибка диалога | «Failed to {add|update} {category|card}. Please try again.» | `add-category-dialog.ts:113-115` |
| Snackbar успеха | «{Объект} {added|updated|deleted} successfully» | «Card added successfully», «Account created successfully» |
| Snackbar ошибки | «Failed to delete {category|card}», «Verification expired, please confirm your email again» | `category.ts` |
| Загрузка | «Loading {что}…» (с многоточием-символом) | «Loading cards…» |
| Пусто | «No {что} yet. Click "{кнопка}" to create one.» | `category.html` |
| Порядок и страницы | «Sort by», «Newest first», «A–Z», «Z–A»; число `57 cards` / `1 category`, при поиске `7 found`; кнопки «Previous page», «Next page», «Page 3»; узкий ряд `3 of 9` | `lists.md` |
| Поиск | «Searching {что}…», `No {что} match "{query}"`, «Couldn't search {что}. Check your connection and try again.», `Results for "{query}"` | `search.md` |
| Ошибка загрузки | «Couldn't load {что}. Check your connection and try again.» | `category.html` |
| Подтверждение удаления | `Are you sure you want to delete "{name}"?` | `cards.ts` |
| Подсказка недоступности | «Add at least 10 cards to play» | `cards.ts` |
| Идёт сохранение | «Saving…» (только `sr-only`) | `add-category-dialog.html:25` |
| Ограничения и блокировки | «Too many {requests / failed attempts / codes …}. Try again in {N} min.» — причина, затем что делать; без «please»; N — минуты вверх, минимум 1 | `auth.md`, «Тексты ошибок» |
| Подсказка нового пароля | «At least 8 characters. A phrase of several words works well.» | `auth.md`, «Поле пароля» |
| Snackbar после смены/сброса пароля | «Password changed. Sign in with your new password» (сброс), «Password changed. Other devices were signed out» (смена): `Password changed` + что дальше; вместо «… successfully», когда у результата есть следствие | `auth.md`, «Snackbar» |
| Кнопки навигации auth | «Back» (стрелка `arrow_back` + текст), «Resend code», «Forgot password?», «Change password» (шаг сброса и пункт меню), «Change» (диалог) | `auth.md` |
| Title страницы | «{Название} – Gravis» (en dash) | «Log in – Gravis» |
| Помощник | кнопка и имена — «Assistant» (кнопка и диалог), «Close assistant»; действия в чате — «New chat», «Send», «Stop», «Create», «Cancel», «Retry», «Jump to latest»; итог — «N cards added to {name}»; лимит — «Daily message limit reached. Try again in {N} h.» | `assistant.md`, «UI» |

Тон: нейтральный, без восклицаний и извинений, без «пожалуйста» (единственное «Please try
again» — в ошибках диалогов). Обращение на «you/your». Имя действия сохраняется в цепочке:
«Add» → «Card added successfully», «Delete» → «Card deleted successfully».

## 12. Расхождения

Только факты; «правильный» вариант не выбирается.

**С `gravis.png`**

1. Диалоги — тональная поверхность Material, в референсе все карточки белые; белые (`bg-card`) —
   страничные списки, header, карточки Play и auth.
2. Кнопки: Material-кнопки в диалогах pill (9999 px, замер), кнопки в шапке страниц и на auth — 8 px;
   в референсе кнопка «Download» — прямоугольник с мягким скруглением (rounded-lg).
3. Активный пункт sidebar: сплошная заливка `primary-500` + белый текст (`sidebar.scss:1-8`);
   в референсе — светлая подложка и вертикальная полоса слева.
4. Header: в референсе слева заголовок страницы с подзаголовком, справа круглые иконки-кнопки
   поиска и уведомлений, кнопка Download, аватар с шевроном; в коде — бренд/гамбургер слева,
   поле поиска, кнопка помощника и аватар (код).
5. Группа «Other» (Setting, Help, Logout) внизу sidebar есть в референсе; в коде одна группа
   «Main», выход — в меню аватара (код).

**Внутри кода**

6. Два фиолетовых: Material `primary` `#7d00fa` (замер; кнопки диалогов, Retry) и `primary-500`
   `#7c3aed` (логотип, аватар, Add-кнопки). На auth остался один: `app-auth-card` переопределяет
   `--mat-sys-primary`.
7. Три красных ошибки: `mat-error` `#ba1a1a` (Material), `error-700` `#b91c1c`
   (`formError`/`saveError`), `danger-500` `#ef4444` (hover delete); `error-500` и
   `danger-500` — одно значение, `error-500` не используется.
8. `text-secondary` и `text-muted` — один и тот же `#6b7280`.
9. Токены, не используемые в коде: `accent-600`, `sidebar-active`, `sidebar-active-text`,
   `success-500`, `error-500`, `primary-400/800/900`; `sidebar-active*` продублированы
   значениями в `sidebar.scss:2-3`.
10. Цвета Tailwind-палитры вне токенов: `border-gray-200` (10 вхождений), `bg-gray-100` (3),
    `border-gray-100`, `bg-green-50`, `bg-red-50`, `bg-black/40`; критерий «цвета из токенов»
    (`app-shell.md`) про hex в шаблонах, эти утилиты под него не попадают.
11. Два размера и вес бренда: header `text-xl font-semibold`, sidebar `text-lg font-bold`
    (`header.html:54`, `sidebar.html:34`).
12. Решено: веса 600 и 700 используются (`header.html:54`, `cards.html`, `play-dialog.html:18`) и
    теперь подключены (`index.html`); раньше их рисовал синтетический жирный.
13. H1: на auth 700 28/34 (`auth-card.scss`), на страницах списков `text-2xl font-semibold` (24 px).
14. Title страницы vs h1: «Log in – Gravis» / «Log in to Gravis»; «Create account – Gravis» /
    «Create your account»; «Reset password – Gravis» / «Reset your password»; «Verify your email –
    Gravis» / «Verify your email», но «Check your email – Gravis» / «Check your email»; «New password –
    Gravis» / «Choose a new password»; «Your details – Gravis» / «Complete your profile»
    (`app.routes.ts` vs `login.html`, `flow-copy.ts`, `register-details.html`).
15. Регистр: заголовки диалогов, кнопки в шапке страниц, пункты меню Play и «Show Notes» —
    Title Case («Add Category», «Mode First»); заголовки auth, labels, snackbar и тексты
    состояний — sentence case. Один и тот же объект в цепочке: кнопка «Add Category» →
    snackbar «Category added successfully».
16. Три способа disabled: `disabledInteractive` (кнопки форм, `login.html:63`), `aria-disabled`
    (Play с тултипом, `cards.html`; стрелки переключателя, `pager.html`), нативный `disabled`
    (Check в Play, `play-dialog.html`), Back/Next — `disabledInteractive` (`:190-191`).
17. Ошибки валидации: на auth — только после `touched`; в диалогах — сразу
    (`login.html:22` vs `add-category-dialog.html:8`).
18. Решено: `mat-card` на auth больше нет. Урок остаётся: Tailwind-утилита лежит в `@layer utilities`
    и проигрывает любому безслойному правилу Material, поэтому вид Material-компонентов меняем их
    CSS-переменными или scss компонента, а не утилитами.
19. `color="warn"` на кнопке Close в Play (`play-dialog.html:167`): в M3 игнорируется
    (`confirm-dialog.scss:1`), кнопка выглядит как обычный `mat-button`.
20. Размеры зон нажатия: icon-кнопки header/sidebar 36×36 (`w-9 h-9`), Material-кнопки
    40 px; кнопка Show Notes `min-h-6` (24 px) (`cards.html`).
21. Фокус-кольцо: 2 px `primary-700` offset 2 везде, кроме флип-карточки и списка ответов
    Play (3 px `primary-500`, внутрь) и строки категории (на `::after`).
22. Отправка формы на auth не показывает прогресс (только `aria-disabled`-вид кнопки), а
    диалоги показывают оверлей со спиннером (`styles.scss:41-66`).
23. Шрифты Roboto и Material Icons грузятся с Google CDN (`index.html:9-15`), локальных копий
    нет (по коду).
24. Решено вместе с 18 (`mat-card-content` перебивал flex-утилиты).
25. `subscriptSizing` по умолчанию `fixed` (20 px): сообщение в две строки (подсказки и ошибки
    паролей на 320 px) выходило бы за зарезервированное место, поэтому у поля кода verify и
    нового пароля (details, сброс) стоит `dynamic` (п. 10.5). То же у последнего поля каждой
    auth-формы: `fixed` резервирует ровно строку ошибки, без зазора под ней (раздел 6). На auth у этих полей
    `dynamic` с `min-height` зоны сообщения (п. 10.1), чтобы ошибка не меняла высоту карточки.
