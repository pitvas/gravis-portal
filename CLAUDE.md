# gravis-portal

SPA для изучения слов карточками: категории → карточки → режим игры. Angular 22
(standalone, signals), Angular Material, Tailwind 4. Backend — соседний репозиторий
`../gravis-api` (Express + MongoDB).

## Команды

- `npm start` — dev-сервер на http://localhost:4200; запросы `/api/*` он проксирует на
  http://localhost:3000 (`proxy.conf.json`), API поднимается из `../gravis-api` через `npm run dev`.
- `npm run build` — prod-сборка в `dist/gravis-portal/browser`. Бюджет initial-чанка:
  warning 500 kB, error 1 MB.
- `npm test` — разовый прогон Vitest: портал (`@angular/build:unit-test`, jsdom) и затем Function
  (`npm run test:functions`, `vitest.functions.config.mts`, node, тесты в `tests/functions/`);
  `npm run test:watch` — watch портала. Спеки портала — `*.spec.ts` рядом с кодом.
- `npm run lint` — angular-eslint (flat config `eslint.config.js`, без type-aware правил) по `src/`,
  `functions/`, `tests/`; `npm run typecheck:functions` — `tsc --noEmit` по `tsconfig.functions.json`.
- `npm run check` — lint + typecheck:functions + тесты + сборка; `npm run format` — prettier по `src/`, `functions/`, `tests/`.
- Husky-хуки: pre-commit = lint-staged (eslint --fix + prettier), pre-push = тесты + `npm run build`.
- CI (`.github/workflows/ci.yml`): `npm ci --ignore-scripts` + `npm run check` на PR в `dev` и `main` и на push в них. PR мёржим
  только с зелёным CI. Новая проверка добавляется в `npm run check`, а не в workflow; чужие actions закреплены по SHA.
- Телеметрию postinstall-скриптов `@hashbrownai/*` выключает `do-not-track=true` в `.npmrc` (не удалять); при установке
  дополнительно ставь `HASHBROWN_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1`. Версии этих пакетов закреплены точно (до 1.0 минорные версии ломают API).
- Форматирование — prettier (`.prettierrc`).
- Node: `.node-version` (24.22.1) и `engines` в package.json — Angular 22 требует Node `^22.22.3 || ^24.15.0 || >=26`; Cloudflare Pages берёт версию из `.node-version`.

## Архитектура

- `src/app/app.routes.ts` — все страницы и layout-ы грузятся лениво (`loadComponent`):
  при eager-импортах Material попадает в initial-чанк и сборка вылетает за бюджет.
  - `/auth/*` (`AuthLayout`, `publicGuard`): `login`; регистрация `register/email` →
    `register/verify` (`pendingEmailGuard`) → `register/details` (`verifiedGuard`); сброс пароля
    `reset/email` → `reset/verify` (`pendingEmailGuard`) → `reset/password` (`verifiedGuard`).
    Шаги email и verify — общие компоненты (`pages/auth/auth-email`, `auth-verify`), вариант задаёт
    `data: { flow: 'register' | 'reset' }` маршрута; guard-ы читают тот же `data.flow`.
  - `/` (`MainLayout`, `authGuard`): `category`, `category/:id/cards`.
- `src/app/pages/` — страницы. Общая логика `category` и `cards` — `list-page-controller.ts`
  (`ListPageController`): цель запроса одним `computed` (одно действие — один GET), страница в адресе
  (`?page=`), перезапрос после каждой записи, фокус, прокрутка и live-регион; на страницах — только
  разметка и диалоги. Тесты обеих — общий набор `src/app/testing/list-page-suite.ts`;
- `src/app/components/` — layout-ы, диалоги
  (add-card, add-category, confirm, play, change-password; play сам загружает все карточки категории),
  `pager` (переключатель страниц) и `sort-bar` (число записей и выбор порядка), `search-field` (поле поиска: `header` —
  live, debounce 300 мс; `drawer` — по Search/Enter; запрос от двух символов, правило — `effectiveQuery`
  в `services/search.ts`; без Material, Header общий с AuthLayout), `auth-card` (карточка шага `/auth/*`:
  «Back», номер шага, заголовок, вид кнопок) и `password-toggle` (кнопка показа пароля для
  `mat-form-field`). Диалог смены пароля открывает `MainLayout` по событию пункта «Change password»
  из `Header` (тот общий с `AuthLayout`, импортировать диалог в него нельзя: код попал бы на страницы
  входа); `restoreFocus` — кнопка-аватар, которую Header отдаёт в событии.
- Помощник (чат-бот, спека `docs/specs/assistant.md`): модель, системная инструкция и инструменты — в API
  (`POST /api/assistant`), портал показывает ответ и сам выполняет инструменты (читает категории и карточки,
  показывает черновик). Пишет в базу только кнопка «Create» в черновике.
  - `components/assistant-panel/` — оболочка в `MainLayout`: режимы по ширине, фокус, «New chat». Чат она грузит
    динамическим `import()` при первом открытии (`ASSISTANT_CHAT_LOADER`): статический импорт из
    `assistant-chat/` утянет hashbrown в чанк `MainLayout`. Чат живёт, пока жив layout: закрытие панели ответ не прерывает.
  - `components/assistant-chat/` — `assistant-store.ts` (ходы, история для модели, черновики, предел сообщений;
    о фокусе и прокрутке не знает, сообщает `events$`), `assistant-adapter.ts` (единственное место с hashbrown:
    Bearer, один `refresh()` на `401`, отмена), `assistant-context.ts` (блок `<context>`: открытая категория и
    судьба черновика), `assistant-draft.ts` (приводит карточки модели к пределам API), `reply-text.ts`
    (ответ — обычный текст, только интерполяция); остальное — компоненты.
  - `services/assistant-panel.ts` — открыта ли панель, метка нового, тексты для live-региона в `MainLayout`.
  - Имя, email и заметки сохранённых карточек модели не отправляем.
- Демо без регистрации (спека `docs/specs/demo.md`): «Try the demo» на странице входа создаёт временный аккаунт
  (`AuthService.startDemo()`, `POST /api/auth/demo`). Демо узнаём только по `user.demoExpiresAt` (`AuthService.isDemo`);
  меню аватара в нём своё: срок, «Create account», «Leave demo», оба пункта сразу удаляют демо через `logout`. Тексты и
  коды — `services/demo.ts` (без Material и hashbrown: его читают Header и страница входа). Числа пределов — только в
  `../gravis-api/docs/demo.md`.
- `src/app/services/` — HTTP и состояние на signals:
  - `auth.ts` — access-токен только в памяти (signal), профиль в localStorage лишь как
    кэш UI; при старте `init()` восстанавливает сессию через `/api/auth/refresh` (httpOnly-cookie);
    `refresh()` — единственный вызов `/refresh` (init и interceptor): один общий запрос на вкладку
    (параллельные вызовы его делят, отписка подписчика его не отменяет), под замком вкладок
    `navigator.locks`, таймаут 10 с;
  - `auth.ts` также `changePassword()` (`POST /api/account/password`, вне `/api/auth/`, чтобы
    interceptor ставил Bearer): успех кладёт токен и профиль, ответ не теряется при отписке;
  - `auth.interceptor.ts` — Bearer-заголовок; на 401 вызывает `auth.refresh()` и повторяет свой запрос
    (если токен уже обновился — сразу повтор), при неудаче refresh — один раз logout и редирект на `/auth/login` (при `401` ставит `AuthService.sessionExpired`,
    сообщение показывает страница логина: snackbar не должен попадать в initial-чанк);
  - `auth-lock.ts` — общий замок вкладок (`AUTH_LOCK_NAME`, `runUnderAuthLock`) и `authLockInterceptor`:
    запрос с меткой `UNDER_AUTH_LOCK` в `HttpContext` (сейчас смена пароля) выполняется под тем же
    замком, что и `/refresh`, с потолком 20 с; отписка подписчика запрос не отменяет. Список
    interceptor-ов — `auth-interceptors.ts` (`AUTH_INTERCEPTORS`, его же берёт `app.config.ts`): lock-interceptor
    стоит ПОСЛЕ `authInterceptor`, иначе на 401 `refresh()` ждёт замок, который держит сам запрос, и оба
    виснут;
  - `page-restore.ts` — страница приложения, восстановленная браузером из back/forward cache без сессии, перезагружается:
    навигации Angular при этом нет, и `authGuard` сам не запустится. Выход по той же причине идёт через `location.replace`;
    проверять «Назад» — в полном Chrome: headless-shell такой кэш не поддерживает;
  - `auth-flow.ts` — состояние флоу регистрации и сброса (email, токен, метка конца кулдауна
    «Resend code», черновик поля email; только в памяти) и запросы кодов; `auth-errors.ts` — тексты
    ошибок по `code` API (одна таблица, N минут из `Retry-After`); `auth-forms.ts` — email-паттерн,
    длина пароля в code points после NFC, матчер подтверждения; `countdown.ts` — отсчёт до метки
    времени;
  - `category.ts`, `cards.ts` — запросы списка и записи. Порядок, поиск и страницы считает API
    (`?page&limit&sort&q`, 12 записей, `list-page.ts`), портал ничего не сортирует и не правит локально:
    успешная запись шлёт `changed$`, страница запрашивает список заново. `list-state.ts` (`ListState`) —
    то, что на экране (полный список или найденное), спиннер через 200 мс; `list-sort.ts` (`ListSort`) —
    порядок в localStorage, отдельно для категорий и карточек; `load-status.ts` — `LoadStatus`. Play
    считается по `totalAll` (все карточки категории, без учёта поиска). `loadPage` возвращает холодный
    Observable: подписывается страница, прежний GET отменяет её `switchMap`;
  - `search.ts` — `SearchService`: применённый запрос (в памяти, после trim), область
    (`categories | cards`, от неё подпись поля) и `epoch` (вход на страницу сбрасывает запрос и
    отменяет debounce поля);
- `src/environments/` — `apiBaseUrl` пустой: запросы относительные (`/api/...`), без CORS и `withCredentials`;
  prod-версия подменяется через `fileReplacements`.
- `functions/api/[[path]].ts` — Cloudflare Pages Function, same-origin прокси `/api/*` в API
  (env `API_ORIGIN`, `PROXY_SECRET`; спека `docs/specs/api-proxy.md`). Тесты и конфиги в `functions/` не
  класть: Cloudflare делает маршрут из любого `.ts` там.
- `public/_redirects` — SPA-фолбэк для Cloudflare Pages; `public/_routes.json` — Function только для `/api/*`;
  `public/_headers` — CSP и прочие заголовки безопасности (поэтому в `angular.json` `inlineCritical: false`:
  встроенные скрипты `script-src 'self'` блокирует).

## Соглашения

- Standalone-компоненты, отдельные `.html`/`.scss`, signals в шаблонах, `inject()`.
- Загрузка списков — через `LoadStatus` (`idle | loading | loaded | error`): спиннер,
  повтор при ошибке и честное пустое состояние — разные случаи.
- Асинхронность — RxJS по скиллу `portal-rxjs`: сервис возвращает Observable и сам не подписывается,
  компонент собирает один `pipe` с `takeUntilDestroyed`, в `subscribe` — только синхронный финал.
  Вложенные подписки, `await` и Promise поверх Observable не пропускает линт.
  Исключение — `assistant-adapter.ts`: hashbrown требует Promise от транспорта и инструментов, наружу файл
  отдаёт только Observable.
- HTTP-вызовы — только в сервисах. Контракт API пока продублирован вручную: меняя
  типы, сверяйся с `../gravis-api/src/services/*.service.ts` и `src/middleware/validate.ts`.
- Изменилось поведение или название кнопки, которое видит пользователь, — поправь и текст, по которому отвечает
  помощник: `../gravis-api/src/content/assistant-help.ts`. Иначе он будет объяснять то, чего уже нет.
- Material — для диалогов, snackbar, меню, карточек; Tailwind — для раскладки.
- Комментарии — на русском и объясняют «зачем», а не «что».
- Известный баг в проде фиксируем тестом с ПРАВИЛЬНЫМ поведением, помеченным `it.fails(...)` и
  комментарием `// BUG: …` (как в `../gravis-api`); код не чиним, пока координатор не решит.
- В unit-тестах глобальный `localStorage` недоступен (Node 26): подменяйте через `stubWebStorage()`
  из `src/app/testing/memory-storage.ts` и снимайте `vi.unstubAllGlobals()` в `afterEach`.
- Не «чинить» сборку повышением бюджетов в `angular.json` — уменьшать initial-чанк.

## Спеки

`docs/specs/` — живые спеки фич (индекс и шаблон — `docs/specs/README.md`, дизайн-референс —
`docs/specs/assets/gravis.png`). Новая фича начинается с новой спеки; изменение
поведения — с правки спеки. Критерии приёмки в спеках — основа для тестов.

`docs/design-system.md` — текущий визуальный стиль (токены, типографика, паттерны компонентов).
Новый экран строится из его паттернов; новый паттерн сначала описывается там.

## Git-флоу

1. Ветка от `dev`: `git checkout -b <name> origin/dev`.
2. Коммиты в формате `[<name>] - <описание на английском>`.
3. `git push -u origin <name>` → PR в `dev` → merge (merge commit, ветку не удалять).
4. PR `dev` → `main` → merge. `main` — продовая ветка.

Напрямую в `dev` и `main` не пушить никогда; в `main` попадает только `dev`.
Репозиторий **публичный** (портфолио), `../gravis-api` — приватный. Незакрытые уязвимости,
остаточные риски и внутренние слабости API описываем только там (`docs/security-review.md`,
`docs/asvs-auth.md`), а не в спеках, коммитах и PR портала.

На GitHub включена защита `dev` и `main`: изменения только через PR с зелёным CI, без force-push и удаления ветки, правила
действуют и на владельца. Что в `main` попадает только `dev`, GitHub не проверяет, это и остальное страхует хук
`.claude/hooks/guard-bash.sh`: блокирует push в `dev`/`main`, force-push, PR и merge
в `main` не из `dev`, `reset --hard`, `clean -f`, `branch -D` и чтение `.env`.

## Агенты и скиллы

- Код и тесты пишет субагент `portal-developer` (Sonnet 5.5, скиллы `angular-developer`,
  `portal-rxjs` и `vitest`). Координатор ставит задачу, проверяет результат и ведёт git-флоу.
- Дизайн до кода — субагент `ui-designer` (Sonnet 5.5, скиллы `frontend-design` и
  `better-accessibility`): на этапе спеки пишет раздел UI (макет, состояния, тексты, компоненты
  и токены, доступность) и ведёт `docs/design-system.md`; код не пишет. Вызывается, если нужен
  экран, диалог или компонент без паттерна в `design-system.md`, или при явной визуальной
  правке; правки только поведения и переиспользование готового паттерна — без него.
  `design-system.md` для него — brief: новые шрифты, цвета и формы он не вводит. Исключение —
  пользователь прямо просит изменить внешний вид: координатор пишет в задаче «визуальная
  переделка» и называет экраны, тогда агент меняет и стиль, с пометкой «(план)» в `design-system.md`;
  координатор снимает её, когда код готов.
- Ревью UI/UX и доступности — субагент `ui-reviewer` (Sonnet 5.5, скиллы
  `web-design-guidelines` и `better-accessibility`): код не меняет, отдаёт находки с готовыми
  правками; вносит их `portal-developer`. Браузерные проверки — только против localhost,
  который поднял координатор.
- Скиллы проекта лежат в `.claude/skills/`; `portal-rxjs` — свой, правим его сами, у сторонних версии — в `skills-lock.json`;
  восстановить: `npx skills install`. Ставить новые — после проверки skillspector,
  `npx skills add <owner/repo> -s <skill> -p -a claude-code --copy`.
- Визуальная проверка UI — Playwright MCP против `npm start` с локальным API;
  сверять с `docs/design-system.md` и `docs/specs/assets/gravis.png`.
