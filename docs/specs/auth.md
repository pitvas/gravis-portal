# Аутентификация

## Цель
Регистрация по email с подтверждением кодом (3 шага), вход по email/паролю, сохранение сессии между перезагрузками, прозрачное обновление токена и выход.

## Пользовательский сценарий
**Регистрация**
1. `/auth/register/email`: пользователь вводит email, жмёт Next -> `send-code`, на почту уходит 6-значный код (TTL 10 мин).
2. `/auth/register/verify`: вводит код, Next -> `verify-code`. Если `verified: true` — портал помечает email подтверждённым (`emailVerified`), сохраняет `verificationToken` в памяти (если пришёл) и идёт дальше, иначе ошибка на поле кода («Code is incorrect or expired») и фокус в нём.
3. `/auth/register/details`: first name, last name, password, confirm password, Finish -> `register` (с `verificationToken`). Без подтверждённого email (например, после перезагрузки) шаг недоступен — редирект назад. Успех: snackbar «Account created successfully» (5 с), переход на `/category` (пользователь сразу залогинен).

**Вход**: `/auth/login`, email + пароль, Log in -> `/category`. Ссылка «Create account» ведёт на регистрацию.

**Перезагрузка**: при старте приложение тихо вызывает `/refresh` (cookie), токен в памяти восстанавливается до первой навигации.

**Протухший access-токен**: защищённый запрос получил 401 -> interceptor вызывает `/refresh`, повторяет запрос; параллельные 401 ждут один общий refresh. Если refresh упал — сессия очищается, переход на `/auth/login`.

**Выход**: аватар -> Sign out -> `logout`, затем полная перезагрузка на `/auth/login`.

## UI
Каждый шаг — отдельный компонент с `mat-card` по центру (`max-w-md`), кнопки в `mat-card-actions`.
- **Форма и Enter**: поля и кнопка действия внутри `<form (ngSubmit)>`, кнопка `type="submit"`. Обработчик первой строкой отсекает невалидную форму и повторную отправку во время запроса (`isSubmitting`); на невалидной форме (Enter или клик) все поля помечаются touched (видны `mat-error`) и фокус уходит на первое невалидное поле.
- **disabledInteractive**: кнопка действия при невалидной форме или во время запроса не `disabled`, а `aria-disabled="true"` (`disabledInteractive`), выглядит как disabled, но остаётся в Tab-порядке и не теряет фокус при отправке.
- **Заголовок**: название шага — `<h1 tabindex="-1">` внутри `mat-card-title` (фокус после навигации, см. [app-shell.md](app-shell.md)).
- **Ошибки**: ошибка запроса, относящаяся к форме, показывается inline в постоянной области `<p role="alert">` над кнопками (текст из сигнала `formError`, цвет `error-700`, сбрасывается при новой отправке и при правке любого поля формы). Snackbar — только для ошибок, после которых происходит переход на другую страницу (без автозакрытия, с кнопкой Close).
- **Поля**: у всех есть `name`; у email `spellcheck="false"` и `autocapitalize="none"`, у кода `autocapitalize="none"`.
- **register-email**: поле Email; обязательно, паттерн `^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$`. Ошибка отправки: inline «Failed to send verification code».
- **register-verify**: подзаголовок «Enter the 6-digit code sent to {pendingEmail}»; поле `maxlength=6`, `inputmode=numeric`, паттерн `^\d{6}$`. Сетевая ошибка: inline «Failed to verify code». Неверный код (`verified: false`): только ошибка `invalidCode` на контроле (`aria-invalid`, `mat-error` «Code is incorrect or expired», снимается правкой кода) и фокус в поле; `role="alert"` не используется, чтобы не объявлять ошибку трижды (alert + live-подвал поля + фокус).
- **register-details**: firstName, lastName (обязательны, max 50), password (обязателен, min 8), confirmPassword (обязателен, совпадение с password — валидатор группы `passwordsMatch`; `ErrorStateMatcher` на поле учитывает ошибку группы, поэтому confirmPassword получает `aria-invalid` и видимый «Passwords do not match»). Ошибка `400 Email not verified`: snackbar «Verification expired, please confirm your email again» (без автозакрытия) и переход на `/auth/register/email`. Прочие ошибки: inline `err.error.error` или «Failed to create account».
- **login**: email (тот же паттерн), password (обязателен). Ошибка: inline `err.error.error` или «Invalid email or password».

## Контракт API
Базовый путь `/api/auth`. Все вызовы с `withCredentials: true`. Тело запроса проходит zod: email = `z.string().trim().toLowerCase().pipe(z.email())` (пробелы вокруг email обрезаются до валидации формата, 400 не дают).

| Метод | Путь | Тело | Успех | Ошибки |
|---|---|---|---|---|
| POST | `/send-code` | `{ email }` | `200 { success: true }`. Если email уже зарегистрирован — тоже `200 { success: true }`, но письмо не шлётся (не раскрываем существование) | `400` validation; `429 { error: "Too many code requests, try again later" }` (5 / 15 мин / IP); `502 { error: "Email delivery failed" }` |
| POST | `/verify-code` | `{ email, code }`, `code` = `^\d{6}$` | `200 { verified: true, verificationToken }` (старый API токен не возвращает; 64 hex-символа, одноразовый) при верном коде. Неверный/истёкший/отсутствующий код — `200 { verified: false }` без токена (не 4xx). На код — 5 проверок (засчитывается и верная); после лимита даже верный код даёт `verified: false`, неподтверждённый код удаляется (нужен новый `send-code`), а уже подтверждённый и его токен сохраняются | `400` validation; `429 { error: "Too many requests, try again later" }` (10 / 15 мин / IP) |
| POST | `/register` | `{ email, firstName (1–50, trim), lastName (1–50, trim), password (8–128), verificationToken (отправляется, только если есть) }` | `201 { token, user: { id, email, firstName, lastName } }` + `Set-Cookie: refreshToken` | `400 { error: "Email not verified" }` (нет/неверный `verificationToken` — это или `400 Validation failed`); `409 { error: "Email already registered" }`; `400` validation; `429` |
| POST | `/login` | `{ email, password (min 1) }` | `200 { token, user }` + cookie | `401 { error: "Invalid credentials" }` (и для неизвестного email, и для неверного пароля); `400`; `429` |
| POST | `/refresh` | пусто; refresh-токен из cookie | `200 { token, user }` + новая cookie (ротация) | `401 { error: "Unauthorized" }` (нет cookie, cookie чистится); `401 "Invalid refresh token"`; `401 "Token reuse detected"` (вся семья токенов удаляется); `401 "Refresh token expired"`; `401 "User not found"`; `429` (60 / 15 мин) |
| POST | `/logout` | пусто; cookie | `200 { success: true }`; cookie очищается. Без/с неизвестной cookie — тоже успех | `429` |

Токены:
- Токен подтверждения email (`verificationToken`): выдаётся `verify-code`, привязывает `register` к клиенту, подтвердившему email. Хранится только в памяти портала (`AuthService.verificationToken`); факт подтверждения — отдельный `AuthService.emailVerified`, не в `localStorage`/`sessionStorage`.
- Access: JWT `{ userId, email }`, подпись `JWT_SECRET`, TTL `JWT_ACCESS_TTL` (по умолчанию `15m`). Хранится только в памяти портала (`AuthService.token`).
- Refresh: 40 случайных байт hex; в БД хранится sha256; cookie `refreshToken`: `httpOnly`, `secure` в production, `sameSite` из `COOKIE_SAMESITE` (`lax`|`none`), `path=/api/auth`, `maxAge` = `REFRESH_TTL_DAYS` (по умолчанию 30) дней. Ротация: старый токен получает `usedAt`, выдаётся новый в той же `familyId`; повторное использование -> удаление всей семьи.
- Пароль: bcrypt, 10 раундов. Код подтверждения: sha256, `CODE_TTL` 10 мин, максимум 5 попыток.
- Email-провайдер: `EMAIL_PROVIDER` = `console` | `resend` | `brevo`.

## Критерии приёмки
- [ ] `/auth/register/verify` без введённого email (после перезагрузки страницы `pendingEmail` пуст) редиректит на `/auth/register/email` (`pendingEmailGuard`).
- [ ] На шаге email кнопка Next disabled при пустом/невалидном email; при валидном вызывает `POST /send-code` с `{ email }` и ведёт на `/auth/register/verify`.
- [ ] На шаге verify код не из 6 цифр блокирует Next; `{ verified: false }` оставляет на шаге, ставит ошибку на поле кода и фокус в него (без `role="alert"`); `{ verified: true, verificationToken }` сохраняет токен в памяти и ведёт на `/auth/register/details`.
- [ ] `/auth/register/details` без `emailVerified` (в т.ч. после перезагрузки) редиректит на `/auth/register/verify`, если есть `pendingEmail`, иначе на `/auth/register/email` (`emailVerifiedGuard`). Шаг verify требует только `pendingEmail`.
- [ ] `verificationToken` и `emailVerified` хранятся только в памяти (не в `localStorage`/`sessionStorage`); `register` отправляет токен в теле, а без токена опускает поле; очищаются после успешной регистрации, в `clearSession()` и при новом `send-code`.
- [ ] При ответе `verified: true` без `verificationToken` (старый API) флоу продолжается на details; `register` уходит без поля `verificationToken`.
- [ ] `register` с `400 Email not verified`: snackbar «Verification expired, please confirm your email again» (без автозакрытия), токен сброшен, переход на `/auth/register/email`.
- [ ] На шаге details Finish disabled, пока: пустое поле, password < 8, firstName/lastName > 50, пароли не совпадают.
- [ ] Успешный `register` сохраняет `token` в памяти и `user` в `localStorage['gravis.user']`, очищает `pendingEmail`, ведёт на `/category`.
- [ ] `register` с ответом `409` показывает `Email already registered` inline (`role="alert"`) и остаётся на странице.
- [ ] Login: пустой пароль или невалидный email блокируют кнопку; `401` показывает `Invalid credentials` inline; успех ведёт на `/category`.
- [ ] Enter в любом поле валидной формы отправляет её; на невалидной — запроса нет; двойная отправка даёт один запрос.
- [ ] Кнопка действия не `disabled`: при невалидной форме и во время запроса у неё `aria-disabled="true"`, фокус сохраняется.
- [ ] Ошибки запроса видны в области `role="alert"` на странице (не в snackbar); новая отправка её очищает.
- [ ] На шаге details при несовпадении паролей у confirmPassword `aria-invalid="true"` и виден «Passwords do not match».
- [ ] У каждой страницы-шага есть `<h1>` (название шага) и свой `<title>`.
- [ ] Access-токен не пишется в `localStorage`/`sessionStorage`.
- [ ] При старте (`init()`) устаревший ключ `localStorage['gravis.token']` (старая версия портала) удаляется безусловно — и при успешном, и при неудачном refresh; `gravis.user` это не затрагивает.
- [ ] Старт приложения: при `POST /refresh` = 200 пользователь остаётся на защищённой странице после перезагрузки; при 401 — редирект на `/auth/login`.
- [ ] `authGuard`: без токена переход на `/category` -> `/auth/login`. `publicGuard`: с токеном переход на `/auth/login` -> `/category`.
- [ ] Interceptor добавляет `Authorization: Bearer` ко всем запросам, кроме URL с `/api/auth/`.
- [ ] 401 на защищённом запросе -> один `POST /refresh`, исходный запрос повторяется с новым токеном; три параллельных 401 дают ровно один refresh.
- [ ] Неудачный refresh: `clearSession()`, переход на `/auth/login`, исходный запрос завершается ошибкой.
- [ ] Refresh успешен, но повторный запрос упал (500, 404, повторный 401): ошибка уходит вызывающему как есть, сессия и новый токен остаются, редиректа на `/auth/login` и второго `/refresh` нет.
- [ ] Sign out: вызывается `POST /logout`, после ответа (успех или ошибка) локальная сессия очищена и браузер ушёл на `/auth/login`; повторный запуск приложения не восстанавливает сессию.
- [ ] API: `refresh` со старым (уже использованным) токеном возвращает 401 и инвалидирует новые токены той же семьи.
- [ ] API: `register` без предшествующего `verify-code` (`verified: true`) либо без/с неверным `verificationToken` -> `400` (`Validation failed` или `Email not verified`).

## Статус и расхождения
Реализовано полностью, исходная спека («бекенд пока не реализован») устарела.
- Исходная спека: «verify на бэкенде проверит код и направит дальше» — по факту `verify-code` возвращает `verified` и одноразовый `verificationToken`, а `register` требует этот токен и перепроверяет серверную отметку `verified` (закрывает захват чужого email, пока жертва на шаге details). Портал совместим с обеими версиями API: без токена в ответе verify-code флоу идёт дальше, register шлётся без поля; проверку токена делает API.
- Расширения относительно исходной спеки: refresh-токены с ротацией и детектом кражи, rate-limit, bcrypt/sha256, 3 email-провайдера.
- **Нет периодического refresh**: комментарий в `gravis-api/src/middleware/rate-limit.ts` говорит «вызывается автоматически каждые 15 мин», но портал вызывает `/refresh` только при старте и после 401 (`services/auth.ts`, `auth.interceptor.ts`). Функционально ок, но комментарий неточен.
- **Контракт портал/API по валидации**: портал не ограничивает password сверху (API: max 128 -> 400 с `details`, snackbar покажет «Validation failed»); firstName/lastName из пробелов проходят `Validators.required` портала, но API после `trim` отклонит (400).
- Портал не приводит email к нижнему регистру — это делает API.
- `send-code` для уже зарегистрированного email возвращает успех; пользователь пройдёт на шаг verify, но код не придёт, а `verify-code` вернёт `verified: false` (нет UX-подсказки «аккаунт уже существует»). Ссылки с verify/details на повторную отправку кода нет.
- Нет восстановления пароля и смены пароля.
- `pendingEmail`, `emailVerified` и `verificationToken` хранятся только в памяти -> перезагрузка на шаге verify возвращает на шаг 1, на шаге details — на verify/email (подтверждение потеряно, нужен новый код).
- Logout делает `window.location.href = '/auth/login'` (полная перезагрузка), а не `router.navigate`, чтобы сбросить in-memory сторы.
- `localStorage['gravis.user']` — только кэш для UI (имя в header), не источник авторизации.

## Связанные файлы
Портал: `src/app/services/{auth.ts,auth.guards.ts,auth.interceptor.ts}`, `app.config.ts` (`provideAppInitializer`), `app.routes.ts`, `components/auth-layout/`, `components/header/`, `pages/auth/{login,register-email,register-verify,register-details}/`.
API: `src/routes/auth.routes.ts`, `controllers/auth.controller.ts`, `services/auth.service.ts`, `services/email/*`, `middleware/{validate,auth,rate-limit,error-handler}.ts`, `models/{user,verification-code,refresh-token}.model.ts`, `config/env.ts`.
