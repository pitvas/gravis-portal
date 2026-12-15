# Восстановление пароля

## Цель
Пользователь, забывший пароль, задаёт новый, подтвердив владение почтой 8-значным кодом. Флоу не раскрывает, зарегистрирован ли email, и после сброса завершает все сессии аккаунта.

## Пользовательский сценарий
1. `/auth/login`: ссылка «Forgot password?» под полем пароля ведёт на `/auth/reset/email`. Введённый на логине email подставляется.
2. `/auth/reset/email`: пользователь вводит email, «Send code» -> `password-reset/send-code`. Ответ одинаков для любого адреса, портал идёт на `/auth/reset/verify`.
   - Аккаунт есть: приходит письмо с кодом (TTL 10 мин).
   - Аккаунта нет: приходит письмо «аккаунта с этим email нет» со ссылкой на регистрацию.
3. `/auth/reset/verify`: вводит код, «Verify» -> `password-reset/verify-code`. `verified: true` — портал сохраняет `resetToken` в памяти и идёт на `/auth/reset/password`. Код не пришёл — «Resend code».
4. `/auth/reset/password`: новый пароль и подтверждение -> `password-reset`. Успех: переход на `/auth/login` с подставленным email, snackbar «Password changed. Sign in with your new password». Автоматического входа нет (OWASP Forgot Password Cheat Sheet): вход идёт обычным путём со всеми проверками.
5. API удаляет все сессии пользователя на всех устройствах, обнуляет счётчик неудачных входов и отправляет письмо «пароль изменён».

**Назад**: `email` -> `/auth/login` (email переносится в форму логина); `verify` -> `/auth/reset/email` (email подставлен); `password` -> `/auth/reset/email` (`resetToken` сбрасывается). Кнопка ведёт на явный маршрут, а не `Location.back()`: после прямого захода по ссылке история браузера увела бы за пределы приложения.

**Залогиненный пользователь** на `/auth/reset/*` не попадает (`publicGuard`); для него есть смена пароля — [auth.md](auth.md), «Смена пароля».

## UI
Шаги email и verify — общие с регистрацией компоненты, вариант задаёт `data: { flow: 'register' | 'reset' }` маршрута: от него зависят тексты, вызываемый метод `AuthService` и следующий маршрут. Шаг нового пароля — отдельный компонент. Правила форм, ошибок, фокуса, «Back», «Resend code» и поля пароля — общие, описаны в [auth.md](auth.md), раздел UI.

Тексты шагов email и verify для `flow: 'reset'`, их состояния, «Back», «Resend code», тексты ошибок по кодам, поле пароля и подсказка — в [auth.md](auth.md), разделы «Шаги email и verify», «Resend code», «Поле пароля», «Тексты ошибок». Здесь — только шаг нового пароля и то, что отличает сброс.

### Шаг `/auth/reset/password`
Заголовок «Choose a new password», подзаголовок «Set a new password for {email}» (адрес `[overflow-wrap:anywhere]`; он уже подтверждён кодом, раскрытия аккаунта нет). `<title>`: «New password – Gravis». Поля: «New password» (`autocomplete="new-password"`, `subscriptSizing="dynamic"` и `auth-zone-hint mb-3`: 36 px под подсказку или ошибку, подсказка «At least 8 characters. A phrase of several words works well.») и «Confirm new password» (`auth-zone-field`: место под ошибку общее с областью ошибки формы); у каждого кнопка показа («Show new password», «Show new password confirmation»). Основная кнопка — «Change password» (то же действие называется так же в snackbar: «Password changed…»), во всю ширину полей; «Back» и «Step 3 of 3» — над заголовком.

```
╭───────────────────────────────────────────────╮   десктоп 448 px; на 320 px (карточка 288 px)
│ ← Back                            Step 3 of 3 │   подсказка переносится на две строки
│ Choose a new password                 (h1)    │
│ Set a new password for you@example.com        │
│ [ New password*                        (eye)] │
│ At least 8 characters. A phrase of several    │
│ words works well.                             │
│ [ Confirm new password*                (eye)] │
│ (место под ошибку; пусто)                     │   32 px (≥640) / 52 px (<640), общее для ошибки
│ [              Change password              ] │   поля и ошибки формы
╰───────────────────────────────────────────────╯
```

| Состояние | Что видно / доступно |
|---|---|
| default | пустые поля, «Change password» `aria-disabled` (пустое поле, короче 8 или длиннее 128 символов, несовпадение); «Back» активна |
| отправка | «Change password» и «Back» `aria-disabled`, фокус на «Change password» |
| `PASSWORD_TOO_COMMON` / `PASSWORD_PERSONAL` | `mat-error` на «New password» («This password is too common. Choose another one» / «Password is based on your name, email or "Gravis". Choose another one»), фокус в поле, шаг не покидается, токен не потрачен — можно отправить снова |
| `RESET_TOKEN_INVALID` | snackbar «Reset expired, please request a new code» (без автозакрытия), `resetToken` сброшен, переход на `/auth/reset/email` |
| `RATE_LIMITED` | область ошибки: «Too many requests. Try again in {N} min.» |
| сбой сети / `500` | область ошибки: «Failed to change password» |
| успех | переход на `/auth/login`, email подставлен, snackbar «Password changed. Sign in with your new password» (5 с); фокус на `<h1>` логина |

Фокус: при открытии шага — `<h1>`; после ошибки поля — в поле; после ошибки в области — остаётся на «Change password»; «Back» — на `<h1>` шага email (токен сброшен). На шаге нет «Resend code» и поля кода.

## Контракт API
Базовый путь `/api/auth/password-reset`. `code` в теле ошибки — машинное поле, по нему портал выбирает поведение; `error` — текст для человека.

| Метод | Путь | Тело | Успех | Ошибки |
|---|---|---|---|---|
| POST | `/send-code` | `{ email }` | `200 { success: true }` для любого валидного email | `400` validation; `429` с `code`: `CODE_COOLDOWN` (60 с на email), `CODE_HOURLY_LIMIT` (5 в час на email), `RATE_LIMITED` (5 / 15 мин / IP); везде `Retry-After` |
| POST | `/verify-code` | `{ email, code }`, `code` = `^\d{8}$` | `200 { verified: true, resetToken }` (64 hex) или `200 { verified: false, reason }`, `reason` = `invalid` \| `attempts_exceeded` | `400` validation; `429 RATE_LIMITED` (10 / 15 мин / IP) |
| POST | `/` | `{ email, resetToken, password }` | `200 { success: true }`; cookie не ставится | `400 RESET_TOKEN_INVALID` (неверный, истёкший или использованный токен); `400 PASSWORD_TOO_COMMON`; `400 PASSWORD_PERSONAL`; `400` validation; `429 RATE_LIMITED` (10 / 15 мин / IP) |

Правила на стороне API:
- **Коды и токены разведены по флоу** (`purpose: 'register' | 'reset'`): код и токен регистрации не подходят для сброса и наоборот, счётчики отправок раздельные.
- **Запись создаётся для любого email**, в том числе без аккаунта (тогда с хешем случайного кода, который никому не отправлен). Иначе по `attempts_exceeded` и по лимитам можно было бы отличить существующий аккаунт от несуществующего.
- Код: 8 цифр из CSPRNG (в регистрации 6: там угаданный код не даёт доступа к чужому аккаунту), в БД sha256, TTL 10 мин, 5 проверок (списание атомарно и до сверки). После пятой запись остаётся до истечения TTL и отвечает `attempts_exceeded`. Новый код аннулирует старый.
- `resetToken` живёт до истечения той же записи, хранится как sha256, одноразовый. Порядок в `POST /`: проверить токен -> проверить политику пароля -> атомарно погасить токен -> сменить пароль. Отклонённый пароль токен не тратит, а два параллельных запроса с одним токеном меняют пароль один раз.
- Сброс работает и при временной блокировке входа, и при отключённом пароле (100 неудач): иначе блокировкой можно было бы надолго запереть чужой аккаунт.
- Письма уходят после ответа, чтобы время ответа не зависело от наличия аккаунта. Сбой отправки: одна повторная попытка через ~5 с, затем `console.error` с маскированным адресом (`p***@gmail.com`) и без кода. Клиент о сбое не узнаёт — для этого есть «Resend code».

### Письма
Общие для всех auth-флоу. Английский, простой HTML в стиле письма с кодом регистрации плюс текстовая версия. Токенов и кодов в ссылках нет; базовый URL ссылок — env `PORTAL_URL`, а не `Host` запроса (подмена `Host` увела бы пользователя на чужой домен).

| Письмо | Когда | Subject | Содержание |
|---|---|---|---|
| Код регистрации (есть) | `send-code`, email свободен | Your Gravis verification code | Код; «It expires in 10 minutes.» |
| Аккаунт уже есть | `send-code`, email занят | You already have a Gravis account | «Someone tried to create a Gravis account with this email, but you already have one. Log in or reset your password.» Ссылки на `/auth/login` и `/auth/reset/email`. «If this wasn't you, you can ignore this email.» |
| Код сброса | `password-reset/send-code`, аккаунт есть | Your Gravis password reset code | Код; «It expires in 10 minutes. If you didn't request this, ignore this email — your password stays the same.» |
| Аккаунта нет | `password-reset/send-code`, аккаунта нет | No Gravis account for this email | «Someone asked to reset a password for this email, but there is no Gravis account with it. You can create one.» Ссылка на `/auth/register/email`. «If this wasn't you, you can ignore this email.» |
| Пароль изменён | успешный сброс или смена | Your Gravis password was changed | Время изменения в UTC; «If this wasn't you, reset your password now.» Ссылка на `/auth/reset/email` |

## Критерии приёмки
Портал:
- [ ] «Forgot password?» на логине ведёт на `/auth/reset/email`; email из формы логина подставлен, в URL его нет.
- [ ] Шаг email вызывает `POST /password-reset/send-code` и при `200` ведёт на `/auth/reset/verify`; текст шага verify не утверждает, что аккаунт существует.
- [ ] `/auth/reset/verify` без email в памяти (после перезагрузки) -> `/auth/reset/email`; `/auth/reset/password` без `resetToken` -> `/auth/reset/email`.
- [ ] Состояния флоу не пересекаются: подтверждённый email регистрации не открывает `/auth/reset/password`, и наоборот.
- [ ] `verified: true` сохраняет `resetToken` только в памяти (не в `localStorage`/`sessionStorage`) и ведёт на `/auth/reset/password`.
- [ ] `password`: пароль короче 8 или несовпадение блокируют отправку; `PASSWORD_TOO_COMMON` и `PASSWORD_PERSONAL` — ошибка на поле нового пароля с причиной и фокусом, пользователь остаётся на шаге и может отправить снова.
- [ ] `RESET_TOKEN_INVALID`: snackbar «Reset expired, please request a new code», `resetToken` сброшен, переход на `/auth/reset/email`.
- [ ] Успех: состояние флоу очищено, переход на `/auth/login`, email подставлен, snackbar показан, запроса `login` нет.
- [ ] Back с каждого шага ведёт по таблице из раздела «Назад»; с `password` сбрасывает `resetToken`.
- [ ] Шаг `password`: высота карточки одна при подсказке, ошибке пароля, «Passwords do not match» и ошибке формы («Failed to change password», «Too many requests…»): 442 px на 1280 и 472 px на 320 (критерии и классы — [auth.md](auth.md), «Высота карточки и место под сообщения»).
- [ ] Шаг `password`: заголовок «Choose a new password», у обоих полей кнопка показа, под «New password» подсказка; `RATE_LIMITED` и сбой показываются в области `role="alert"` («Too many requests. Try again in {N} min.», «Failed to change password»), фокус остаётся на кнопке.

API:
- [ ] `send-code` и `verify-code` отвечают одинаково (статус, тело, заголовки лимитов) для существующего и несуществующего email, включая 6-ю проверку кода и 429.
- [ ] Для несуществующего email уходит письмо «аккаунта нет», для существующего — код; ответ возвращается до завершения отправки.
- [ ] Код регистрации не проходит `password-reset/verify-code`, `verificationToken` не проходит `password-reset`, и наоборот.
- [ ] Успешный сброс: вход со старым паролем — `401`, с новым — `200`; все прежние access- и refresh-токены пользователя отвечают `401`; письмо «пароль изменён» отправлено; счётчик неудач обнулён.
- [ ] Повтор `POST /password-reset` с тем же токеном — `400 RESET_TOKEN_INVALID`; из двух параллельных запросов успешен один.
- [ ] Отклонённый политикой пароль не тратит `resetToken`.
- [ ] При заблокированном входе и при отключённом пароле сброс проходит, после него вход работает.
- [ ] 60-секундный кулдаун и лимит 5 кодов в час действуют на email независимо от IP и отдельно от флоу регистрации.
- [ ] Сбой провайдера: ответ `200`, одна повторная попытка, в логе нет кода и полного адреса.

## Статус и расхождения
Портал: реализовано (P2) — маршруты `/auth/reset/{email,verify,password}`, общие с регистрацией шаги email и verify, отдельный шаг нового пароля; проверено в браузере. API: реализовано (A3; политика паролей и счётчик входов — A2), матрица — `gravis-api/docs/asvs-auth.md`.
Отступления от стандарта и остаточные риски — там же.

## Связанные файлы
Портал: `src/app/app.routes.ts`, `services/{auth-flow.ts,auth.ts,auth.guards.ts,auth-errors.ts,auth-forms.ts}`, `pages/auth/{auth-email,auth-verify,reset-password,login}/`, `components/{auth-card,password-toggle}/`.
API: `src/routes/password-reset.routes.ts`, `controllers/password-reset.controller.ts`, `services/{password-reset.service,verification-codes,code-send-limit,session}.ts`, `services/email/*`, `models/{verification-code,code-send-limit}.model.ts`, `middleware/{validate,rate-limit}.ts`.
Соответствие стандарту: `gravis-api/docs/asvs-auth.md`.
