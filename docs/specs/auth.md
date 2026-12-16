# Аутентификация

## Цель
Регистрация по email с подтверждением кодом (3 шага), вход по email/паролю, смена пароля, сохранение сессии между перезагрузками, прозрачное обновление токена и выход. Ориентир по безопасности — OWASP ASVS 5.0 L1 (матрица — `gravis-api/docs/asvs-auth.md`), правила паролей и восстановления — NIST SP 800-63B-4.

Спека описывает поведение, которое есть в коде; решения и отличия — раздел «Статус и расхождения».

Связанные спеки: [password-reset.md](password-reset.md) — восстановление пароля и тексты всех писем; [api-proxy.md](api-proxy.md) — same-origin прокси и заголовки.

## Пользовательский сценарий
**Регистрация**
1. `/auth/register/email`: пользователь вводит email, жмёт «Send code» -> `send-code`, на почту уходит 6-значный код (TTL 10 мин). Если email уже занят, вместо кода приходит письмо «у вас уже есть аккаунт»; ответ API и экран те же.
2. `/auth/register/verify`: вводит код, «Verify» -> `verify-code`. Если `verified: true` — портал сохраняет `verificationToken` в памяти и идёт дальше, иначе ошибка на поле кода и фокус в нём. Код не пришёл — «Resend code».
3. `/auth/register/details`: first name, last name, password, confirm password, «Create account» -> `register` (с `verificationToken`). Без подтверждённого email (например, после перезагрузки) шаг недоступен — редирект назад. Успех: snackbar «Account created successfully» (5 с), переход на `/category` (пользователь сразу залогинен). Там его уже ждёт стартовый набор: две категории с карточками (см. [categories.md](categories.md#стартовый-набор)).

**Вход**: `/auth/login`, email + пароль, Log in -> `/category`. Ссылка «Create one» в подзаголовке ведёт на регистрацию, «Forgot password?» — на [восстановление пароля](password-reset.md).

**Блокировка входа** (считается по email, есть такой аккаунт или нет):
- первые 5 неудач подряд — обычная ошибка «Invalid credentials»;
- с 6-й — временная блокировка: 1 мин, затем вдвое дольше после каждой новой неудачи, максимум 60 мин. Во время блокировки отклоняется и верный пароль, а попытки не засчитываются;
- после 100 неудач подряд вход по паролю отключён, вернуть его можно только сбросом пароля (NIST 800-63B-4 §3.2.2);
- успешный вход или сброс обнуляет счётчик.

**Смена пароля**: аватар -> «Change password» -> диалог: текущий пароль, новый, подтверждение -> `account/password`. Успех: диалог закрыт, snackbar, пользователь остаётся в аккаунте на этом устройстве, остальные сессии завершены, приходит письмо «пароль изменён». Неверный текущий пароль засчитывается в блокировку входа: иначе украденная сессия позволяла бы подбирать пароль без ограничений.

**Назад** (кнопка «Back», ведёт на явный маршрут; системную кнопку браузера не перехватываем):

| Экран | Ведёт на | Состояние |
|---|---|---|
| `register/email` | `/auth/login` | email переносится в форму логина |
| `register/verify` | `/auth/register/email` | email подставлен, можно исправить опечатку |
| `register/details` | `/auth/register/email` | подтверждение email сбрасывается, введённые имена и пароль теряются |

С `details` не возвращаемся на `verify`: код там уже использован. Шаги сброса — в [password-reset.md](password-reset.md).

**Повторная отправка кода** (шаги verify регистрации и сброса): «Resend code» неактивна 60 с после отправки и показывает обратный отсчёт. Новый код аннулирует старый.
- Если пользователь вернулся на шаг email и нажал «Send code» с тем же адресом, пока идёт кулдаун, портал не шлёт запрос, а ведёт на verify: код уже отправлен, отсчёт продолжается.
- Ответ `429 CODE_COOLDOWN` (например, после перезагрузки) портал обрабатывает так же: переход на verify, отсчёт из `Retry-After`. Если он пришёл на саму «Resend code», пользователь остаётся на шаге и видит тот же отсчёт.

**Перезагрузка**: при старте приложение тихо вызывает `/refresh` (cookie), токен в памяти восстанавливается до первой навигации.

**Протухший access-токен**: защищённый запрос получил 401 -> interceptor вызывает `/refresh`, повторяет запрос; параллельные 401 ждут один общий refresh. Если refresh упал — сессия очищается, переход на `/auth/login`; при ответе `401` там же snackbar «Your session has expired. Please sign in again.». При старте приложения без cookie сообщения нет.

**Несколько вкладок**: refresh выполняется под общим для вкладок замком (Web Locks API, `navigator.locks`). Без него вкладки, открытые одновременно, отправили бы один и тот же refresh-токен, API принял бы второй запрос за кражу и завершил сессию. В браузере без Web Locks refresh идёт без замка.

**Демо без регистрации**: «Try the demo» под формой входа, см. [demo.md](demo.md).

**Выход**: аватар -> Sign out -> `logout`, затем полная перезагрузка на `/auth/login`. Отправленный `logout` доводится до конца, даже если header к этому моменту уже закрыт (например, портал сам ушёл на страницу входа).

**«Назад» после выхода**: страница приложения не возвращается. Выход заменяет её в истории браузера (`location.replace`). Если браузер всё же восстановил страницу из памяти (back/forward cache: снимок вместе с состоянием, навигации Angular нет и guard-ы не запускаются), а сессии в ней нет, портал перезагружает её, и `authGuard` ведёт на `/auth/login`. Страницу с живой сессией и страницы `/auth/*` не перезагружаем: там состояние нужно.

## UI
Каждый шаг — отдельный компонент внутри общей карточки `app-auth-card` по центру (max 448 px): она рисует «Back», номер шага, заголовок и подзаголовок, страница — форму. Токены и паттерны — [design-system.md](../design-system.md): п. 10.1–10.6, 10.9, 10.15–10.17.

### Общие правила (действуют и сейчас)
- **Форма и Enter**: поля и кнопка действия внутри `<form (ngSubmit)>`, кнопка `type="submit"`. Обработчик первой строкой отсекает невалидную форму и повторную отправку во время запроса (`isSubmitting`); на невалидной форме (Enter или клик) все поля помечаются touched (видны `mat-error`) и фокус уходит на первое невалидное поле. Все остальные кнопки внутри `<form>` («Back», «Resend code», показ пароля) — `type="button"` (или ссылки): они не отправляют форму и не реагируют на Enter в поле.
- **disabledInteractive**: кнопка действия при невалидной форме или во время запроса не `disabled`, а `aria-disabled="true"` (`disabledInteractive`), выглядит как disabled, но остаётся в Tab-порядке и не теряет фокус при отправке.
- **Заголовок**: название шага — `<h1 tabindex="-1">` в `app-auth-card` (фокус после навигации, см. [app-shell.md](app-shell.md)).
- **Ошибки**: ошибка запроса, относящаяся к форме, показывается inline в постоянной области `<p role="alert">` над кнопками (место под неё и под ошибку последнего поля зарезервировано, карточка не прыгает: «Высота карточки и место под сообщения»; текст из сигнала `formError`, цвет `error-700`, сбрасывается при новой отправке и при правке любого поля формы). Ошибка, которую можно привязать к полю (неверный код, слабый пароль, неверный текущий пароль), — `mat-error` на поле, фокус в поле, без `role="alert"` (иначе объявится трижды: alert, live-подвал поля, фокус); снимается правкой поля. Snackbar — только для ошибок, после которых происходит переход на другую страницу (без автозакрытия, с кнопкой Close). Тексты по кодам API — таблица «Тексты ошибок».
- **Поля**: у всех есть `name`; у email `spellcheck="false"` и `autocapitalize="none"`, у кода `autocapitalize="none"`.

### Раскладка
Выравнивание: весь текст и поля — по левому краю. Поля и кнопки держат одни и те же левый и правый края: основная кнопка — во всю ширину полей, на verify делит ряд с «Resend code». «Back» — над заголовком, а не в ряду кнопок: три кнопки в ряд на 320 px не помещаются (внутри карточки 240 px). Паттерны — design-system 10.1, 10.15, 10.16.

Логин, десктоп (карточка 448 px) и 320 px (карточка 288 px, поля 240 px) — структура одна:
```
╭───────────────────────────────────────────────╮
│ Log in to Gravis                      (h1)    │  28/700, на <640 px 24/700
│ Don't have an account yet? Create one         │  16/400 серый; ссылка подчёркнута
│ [ Email*                                    ] │
│ [ Password*                            (eye)] │
│                              Forgot password? │  по правому краю поля
│ (область ошибки: пусто)                       │
│ [                  Log in                   ] │
╰───────────────────────────────────────────────╯
```
Verify (шаги email, details и новый пароль — то же, но кнопка одна во всю ширину):
```
╭───────────────────────────────────────────────╮
│ ← Back                            Step 2 of 3 │
│ Verify your email                     (h1)    │
│ Enter the 6-digit code from the email we      │
│ sent to anna@example.com                      │  адрес темнее и 500: его сверяют
│ [ 4 8 2 9 1 3                               ] │  цифры крупные
│ (область ошибки: пусто)                       │
│ [ Resend in 0:42 ] [         Verify         ] │
╰┬─────────────────────────────────────────────┬╯
 ╰─────────────────────────────────────────────╯   край «следующей карточки»: остался 1 шаг
```
- **Номер шага.** Регистрация и сброс — по три шага: email (1), verify (2), details / новый пароль (3). Под карточкой видно столько краёв «колоды», сколько шагов осталось (2, 1, 0); края — декор (`aria-hidden`), смысл несёт текст «Step N of 3», он же описание `h1` (`aria-describedby`): скринридер читает его вместе с заголовком после перехода. У логина ни номера, ни краёв.
- **Кнопка действия до заполнения формы** — светло-фиолетовая (`primary-100` + `primary-700`), не серая: она остаётся в Tab-порядке и по нажатию показывает ошибки полей.
- На 320 px «Resend in 0:42» и «Verify» стоят в одной строке.

### Логин
- Заголовок «Log in to Gravis», подзаголовок «Don't have an account yet? Create one»: «Create one» — ссылка на `/auth/register/email` прямо в тексте, подчёркнута всегда (в строке текста одного цвета мало, WCAG 1.4.1).
- Порядок в DOM и Tab: «Create one», Email, Password, «Show password», «Forgot password?», «Log in».
- «Forgot password?» — текстовая ссылка на `/auth/reset/email` справа под полем пароля, её правый край совпадает с краем поля, зона нажатия не ниже 24 px. Область ошибки — последняя перед кнопкой, ниже ссылки.
- «Back» на логине нет.
- Email из поля логина передаётся в «Forgot password?» через сервис (не через URL; критерий в [password-reset.md](password-reset.md)).

| Состояние | Что видно / доступно |
|---|---|
| default | поля пустые, «Log in» `aria-disabled` (светло-фиолетовая); обе ссылки активны |
| валидно | «Log in» заполнена primary |
| отправка | «Log in» снова `aria-disabled`, фокус на ней; индикатора нет (расхождение 22); обе ссылки активны |
| `401` | область ошибки: текст сервера «Invalid credentials» (запасной «Invalid email or password»), `role="alert"`, фокус остаётся на «Log in» |
| `LOGIN_LOCKED` | область ошибки: «Too many failed attempts. Try again in {N} min or reset your password.»; «Log in» **не** блокируется (пользователь может повторить после ожидания) |
| `PASSWORD_DISABLED` | область ошибки: «Sign-in is disabled after too many failed attempts. Reset your password to continue.»; «Forgot password?» остаётся ссылкой на выход из ситуации |
| `RATE_LIMITED` | область ошибки: «Too many requests. Try again in {N} min.» |

`N` = `max(1, ceil(Retry-After / 60))`. Сообщение статично, не обновляется по таймеру; сбрасывается при правке любого поля и новой отправке.

### Шаги email и verify: регистрация и сброс
Компоненты общие, тексты задаёт `data.flow`. Раскладка и состояния одинаковы.

| Что | `register` | `reset` |
|---|---|---|
| email: `<title>` | Create account – Gravis | Reset password – Gravis |
| email: h1 | Create your account | Reset your password |
| email: подзаголовок | Enter your email and we'll send you a code | Enter the email you used to sign up |
| email: ошибка отправки | Failed to send verification code | Failed to send reset code |
| verify: `<title>` | Verify your email – Gravis | Check your email – Gravis |
| verify: h1 | Verify your email | Check your email |
| email: кнопка | Send code | Send code |
| verify: подзаголовок | Enter the 6-digit code from the email we sent to {email} | If an account exists for {email}, we sent an 8-digit code to that address |
| verify: кнопка | Verify | Verify |
| verify: длина кода | 6 цифр, placeholder `123456` | 8 цифр, placeholder `12345678` |
| verify: ошибка сети | Failed to verify code | Failed to verify code |
| Back с email | на `/auth/login` | на `/auth/login` |
| Back с verify | на `/auth/register/email` | на `/auth/reset/email` |

- Подзаголовок verify верен в обоих случаях: регистрация на занятый email — тоже «письмо отправлено», только без кода; сброс не утверждает, что аккаунт есть. Отдельной подсказки «кода нет в письме» на экране нет: причину объясняет само письмо. Адрес в подзаголовке — `[overflow-wrap:anywhere]` (длинный email не распирает карточку на 320 px).
- Подписи: поле email — «Email», placeholder `you@example.com`; поле кода — «Verification code», placeholder по длине кода; кнопка называет то, что произойдёт: «Send code» (в паре с «Resend code» на следующем шаге), «Verify».
- Фокус при открытии шага — на h1 (route-focus). Поле email при подстановке из логина/«Back» уже заполнено, фокус в него не переносится.

**Email**

| Состояние | Что видно / доступно |
|---|---|
| default | поле (пустое или с подставленным email), «Back» активна, «Send code» `aria-disabled`, если email невалиден |
| отправка | «Send code» и «Back» `aria-disabled` (клик и Enter игнорируются) |
| ошибка сети / `500` | область ошибки: «Failed to send verification code» / «Failed to send reset code» |
| `CODE_HOURLY_LIMIT` | область ошибки: «Too many codes requested for this email. Try again in {N} min.» |
| `RATE_LIMITED` | область ошибки: «Too many requests. Try again in {N} min.» |
| `CODE_COOLDOWN` или тот же адрес во время кулдауна | ошибки нет: переход на verify, отсчёт продолжается |

**Verify**

| Состояние | Что видно / доступно |
|---|---|
| default | поле кода; в ряду кнопок «Resend in m:ss» (кулдаун идёт) или «Resend code» и справа «Verify»; «Back»; «Verify» `aria-disabled`, пока код неполный (6 цифр в регистрации, 8 в сбросе) |
| отправка | «Verify», «Back» и «Resend code» `aria-disabled` |
| `invalid` | `mat-error` «Code is incorrect or expired», `aria-invalid`, фокус в поле, поле не очищается |
| `attempts_exceeded` | `mat-error` «Too many attempts — request a new code», фокус в поле; «Resend code» доступна, когда закончится кулдаун; код вводить дальше бессмысленно, но «Verify» не блокируется — ответ будет тем же |
| ошибка сети | область ошибки: «Failed to verify code» |
| `RATE_LIMITED` | область ошибки: «Too many requests. Try again in {N} min.» |

Поле кода и поле нового пароля (ниже) — `subscriptSizing="dynamic"`: их сообщения длиннее одной строки на 320 px, а при `fixed` (по умолчанию) вторая строка выходит за зарезервированные 20 px и налезает на следующий элемент. Последнее поле перед кнопкой или ссылкой (Email на шагах email, Password на логине, подтверждение пароля) — тоже `dynamic`, но с зарезервированным местом под ошибку: при `fixed` текст стоит вплотную к соседнему элементу, а при `dynamic` без резерва карточка росла на высоту ошибки (решение «поле подрастает» отменено, см. «Высота карточки и место под сообщения»).

### Высота карточки и место под сообщения

Решение пользователя: высота карточки `/auth/*` не меняется, когда появляется ошибка. Layout центрирует карточку по вертикали, поэтому любой прирост высоты сдвигал всю карточку. Раньше пустая область ошибки формы высоты не занимала, а последнее поле стояло с `subscriptSizing="dynamic"` без резерва: ошибка поля давала +20 px на всех семи карточках, ошибка формы +36 (одна строка), +56 (две), +76 (три).

**Что видно одновременно (проверено по коду).** Ошибка последнего поля и ошибка формы вместе не видны: форма уходит на сервер только валидной (кнопка `aria-disabled`, Enter на невалидной формы запроса не шлёт), а правка любого поля сбрасывает `formError`. Поэтому им отведено одно общее место между последним полем и кнопкой («зона»). Исключения: (1) на verify ответ сервера `invalidCode` / `attemptsExceeded` остаётся на поле, пока код не правят, а сбой «Resend code» ставит `formError`: видны оба, зоны хватает одному, карточка в этом редком случае вырастает; (2) на логине между полем и областью ошибки стоит «Forgot password?», общей зоны нет, у поля и у области отдельные; (3) у нового пароля подсказка видна всегда, ошибка её заменяет, поэтому у этого поля свой резерв.

**Размеры зоны** (переменная `--auth-zone` на `:host` `app-auth-card`):

| Ширина | `--auth-zone` | Что помещается без роста |
|---|---|---|
| от 640 px (карточка 448 px) | 32 px | одна строка: ошибка поля 12/16 (20 вместе с отступом 4 px сверху) или ошибка формы 14/20 (отступ 4 сверху) |
| до 640 px (карточка 288–448 px) | 52 px | две строки: ошибка поля 36 px, ошибка формы 44 px |

Порог 640 px — тот же, что у отступа карточки (`auth-card.scss`). Зазор от низа текста до следующего элемента не меньше 8 px при любом числе строк (`padding-bottom: 8px` у области ошибки и у обёртки `mat-error`): у сообщения в одну строку на 320 px он 30–33 px, и это принятая цена. Измерено (Chromium, текст по длине как в «Тексты ошибок»): на 1280 px все сообщения полей и частые сообщения формы в одну строку; на 320 px в две строки — «Password must be at least 8 characters», «Too many attempts — request a new code», подсказка пароля, политика пароля, «Too many requests…», «Too many codes requested…», «Too many failed attempts…»; в три — только `PASSWORD_DISABLED` на логине.

**Редкие длинные тексты не резервируем.** Резерв на 2 строки при 1280 px добавил бы 20 px пустоты под последним полем ради `LOGIN_LOCKED` и `PASSWORD_DISABLED` (оба после серии неудач, оба на экране входа), а на карточке с тремя полями это уже заметная пустота. Такое сообщение растит карточку на недостающие строки (+20 на строку), зазор 8 px сохраняется, текст не обрезан и не налезает. Из таблицы «Тексты ошибок» растят карточку только: на 1280 px — `LOGIN_LOCKED` и `PASSWORD_DISABLED` на логине (две строки, +20), на 320 px — `PASSWORD_DISABLED` на логине (три строки, +20); остальные тексты помещаются в зону на обеих ширинах.

**CSS** — в `auth-card.scss`, правила под `:host ::ng-deep` (поле и `<p>` принадлежат шаблонам страниц, а не карточки; утилита Tailwind проиграла бы безслойным правилам Material):

```scss
:host {
  --auth-zone: 32px;
  @media (max-width: 639.98px) { --auth-zone: 52px; }
}
:host ::ng-deep {
  // Последнее поле, зона общая с областью ошибки формы ниже (email, verify, подтверждение пароля).
  .auth-zone-field .mat-mdc-form-field-error-wrapper { min-height: var(--auth-zone); padding-bottom: 8px; }
  // Последнее поле, зона только его (пароль на логине: ниже ссылка). 1 строка 20 + зазор 12.
  .auth-zone-own .mat-mdc-form-field-subscript-wrapper { min-height: 32px; }
  // Поле нового пароля над подтверждением: подсказка (1 строка на 1280, 2 на 320) или ошибка (до 2 строк).
  .auth-zone-hint .mat-mdc-form-field-subscript-wrapper { min-height: 36px; }
  // Область ошибки формы: пустая занимает зону, с текстом растёт.
  .auth-form-error { margin: 0; min-height: var(--auth-zone); font-size: 14px; line-height: 20px; }
  .auth-form-error:not(:empty) { padding: 4px 0 8px; }
  // Ошибка поля заняла зону — пустая область ошибки формы её не дублирует.
  .auth-zone-field:has(.mat-mdc-form-field-error-wrapper) ~ .auth-form-error:empty { min-height: 0; }
}
```

`<p role="alert" class="auth-form-error text-error-700">{{ formError() }}</p>` заменяет `m-0 text-sm text-error-700 not-empty:mb-4` / `not-empty:mt-3`. Элемент остаётся в DOM всегда, пустой он не получает padding, поэтому объявление ошибки не меняется. Никаких `overflow: hidden` и высот: `min-height` растёт вместе с текстом и увеличенным шрифтом. `:has()` — Baseline 2023, запасного варианта не нужно: без него максимум получится двойная зона (карточка выше, но не обрезана).

**Классы по формам.** Поля, не названные в таблице, не меняются (`fixed`, 20 px).

| Форма | Последнее поле | Остальное | Зона |
|---|---|---|---|
| `login` | «Password»: `subscriptSizing="dynamic"` + `auth-zone-own` | у ряда «Forgot password?» `mt-3 mb-6` → `mb-2` (верхний отступ теперь внутри зоны поля; снизу 8 px + 4 px отступа текста ошибки формы); `<p>` → `auth-form-error text-error-700` | поле: 32 px всегда; ошибка формы: `--auth-zone` (32 / 52), ниже ссылки |
| `auth-email` | «Email»: убрать `mb-5`, добавить `auth-zone-field` | `<p>` → `auth-form-error text-error-700` | общая, `--auth-zone` |
| `auth-verify` | «Verification code»: к `code-field` добавить `auth-zone-field` | `<p>` → `auth-form-error text-error-700` (убрать `not-empty:mt-3`); у ряда кнопок убрать `mt-5` | общая, `--auth-zone` |
| `register-details` | «Confirm password»: убрать `mb-5`, добавить `auth-zone-field`; «Password»: `mb-4` → `auth-zone-hint mb-3` | `<p>` → `auth-form-error text-error-700` | пароль: 36 + 12; подтверждение: общая, `--auth-zone` |
| `reset-password` | то же, что `register-details` («New password» / «Confirm new password») | то же | то же |

Зоны подсказки пароля: при 36 px и `mb-3` от низа 2-строчной ошибки до подтверждения 12 px, от низа однострочной подсказки на 1280 px — 28 px (прежде 16): пустоты чуть больше, зато ничто не прыгает и не упирается в метку следующего поля.

**Высота карточки** (замер в Chromium на описанных классах, все состояния дают одно и то же число; в скобках — смещение верха кнопки действия от верха карточки):

| Карточка | 1280 px | 320 px |
|---|---|---|
| `login` | 434 (354); было 398 | 458 (386) |
| `register/email`, `reset/email` | 338 (258) | 362 (290) |
| `register/verify` | 362 (282) | 362 (290) |
| `reset/verify` (подзаголовок длиннее) | 362 (282) | 386 (314) |
| `register/details` | 594 (514) | 618 (546) |
| `reset/password` | 442 (362) | 472 (400) |

Состояния, проверенные на каждой карточке: без ошибок; «… is required» и «Enter a valid email address» / «Code must be N digits»; на password-формах «Password must be at least 8 characters», политика пароля (две строки) и «Passwords do not match»; на verify «Too many attempts — request a new code» (две строки на 320 px); ошибки формы «Invalid credentials», «Failed to …», «Too many requests. Try again in N min.», «Too many codes requested for this email. Try again in N min.» (на 320 px две строки), `PASSWORD_DISABLED` (три строки на 320 px, на 1280 две): везде высота не меняется, кроме последних строк «растёт на недостающее» (+20 на строку сверх зоны).

Диалоги смены пароля, категории и карточки в эту правку не входят: у них своя область ошибки (п. 10.3).

**Доступность.** Фокус, порядок Tab и объявления не меняются: `<p role="alert">` остаётся постоянным элементом, `mat-error` по-прежнему связан с полем через `aria-describedby`. Цвета сообщений прежние (`error-700` 6.5:1 на белом, `mat-error` `#ba1a1a`), новых пар нет. 320 px и зум 200 %: горизонтального скролла нет, текст растёт вместе с карточкой, а не обрезается. Нового движения нет.

### Resend code (verify регистрации и сброса)
Кнопка `mat-stroked-button type="button" disabledInteractive` в ряду действий сразу слева от «Verify»: «Verify» занимает остаток ширины, у «Resend code» постоянная минимальная ширина, чтобы ряд не прыгал при смене подписей. Подпись: «Resend code» -> «Sending…» (идёт запрос) -> «Resend in 1:00» … «Resend in 0:01» -> «Resend code». Формат `m:ss`, цифры — `tabular-nums`, чтобы кнопка не дрожала.

| Состояние | Подпись | Доступность |
|---|---|---|
| готова | Resend code | обычная кнопка |
| отправка | Sending… | `aria-disabled="true"`, фокус на кнопке |
| кулдаун 60 с | Resend in 0:42 | `aria-disabled="true"`, клик и Enter игнорируются, фокус не теряется |
| успех | сразу кулдаун | статус «Code sent»; поле кода очищено, ошибка `invalidCode` снята, фокус остаётся на кнопке |
| `CODE_COOLDOWN` на самой кнопке | кулдаун из `Retry-After` | статус «A code was sent a moment ago. Check your email.»; запрос не повторяется |
| `CODE_HOURLY_LIMIT`, `RATE_LIMITED`, сбой | снова «Resend code» | область ошибки с текстом из «Тексты ошибок» (для сбоя — «Failed to send verification code» / «Failed to send reset code»), кулдауна нет |

- Объявления скринридеру: один постоянный пустой `<p role="status" class="sr-only">` в карточке (политика `polite`). В него пишутся только «Code sent» (успех повторной отправки), «A code was sent a moment ago. Check your email.» (`CODE_COOLDOWN`) и «You can request a new code now» (кулдаун истёк). Секунды в регион не попадают. Перед повторной записью регион очищается, иначе одинаковый текст второй раз не прозвучит.
- Доступное имя в кулдауне не меняется каждую секунду: видимая подпись — `<span aria-hidden="true">Resend in 0:42</span>`, рядом `<span class="sr-only">Resend code</span>`; состояние «недоступна» читается из `aria-disabled`. Видимая подпись и имя совпадают по первому слову, но не целиком (WCAG 2.5.3, пока кнопка неактивна): принято сознательно, чтобы имя не «тикало» в скринридере.
- Отсчёт считается от метки времени окончания (она хранится в сервисе и переживает уход на email и возврат), а не счётчиком: вкладка в фоне не сбивает его. После 0 подпись переключается сама, фокус не двигается.
- Обновление подписи раз в секунду — не анимация, `prefers-reduced-motion` её не затрагивает; другого движения у шага нет.

### Шаг details
Прежние поля и правила; добавлено: «Back», поле пароля с показом (см. ниже), подсказка под паролем. Лейблы: «Password», «Confirm password». Основная кнопка — «Create account» (snackbar — «Account created successfully»). Заголовок «Complete your profile», подзаголовок «Add your name and choose a password».
- `PASSWORD_TOO_COMMON` -> `mat-error` на «Password»: «This password is too common. Choose another one»; `PASSWORD_PERSONAL` -> «Password is based on your name, email or "Gravis". Choose another one». Фокус в поле «Password», ошибка снимается правкой. Область ошибки при этом пуста.
- «Back» ведёт на `/auth/register/email`; поля формы и подтверждение email теряются без диалога подтверждения: цена ошибки — новый код и повторный ввод.

### Поле пароля (login, details, сброс, смена)
`mat-form-field appearance="outline"` + `matInput type="password"` (переключается на `text`) + `matSuffix`-кнопка. Вставка не блокируется. `autocomplete`: `current-password` (login; «Current password» в диалоге), `new-password` (новый пароль и подтверждение). Чтобы менеджер паролей знал, какому аккаунту принадлежит пароль, у email на логине `autocomplete="username"`, а в формах нового пароля (details, сброс, смена) перед полями пароля стоит скрытое поле `username` с email: оно не входит в форму, в Tab-порядок и в дерево доступности.
- **Доступность кнопки: постоянное имя + `aria-pressed`.** `<button mat-icon-button matSuffix type="button" aria-label="Show password" [attr.aria-pressed]="visible">` — скринридер читает «Show password, toggle button, not pressed / pressed». Имя не меняется, поэтому нет противоречия «Hide password, pressed». Иконка показывает состояние поля: `visibility_off` — пароль скрыт, `visibility` — показан; `mat-icon` декоративен (`aria-hidden`). Тултипа нет (имя есть у кнопки, у паттерна в проекте тултип только на Play).
- Имена кнопок различаются по объекту: «Show password» (login, details), «Show password confirmation» (details), «Show current password» / «Show new password» / «Show new password confirmation» (диалог смены; шаг сброса — «Show new password» / «Show new password confirmation»).
- Каждая кнопка переключает только своё поле. Начальное состояние всегда «скрыт»; после отправки с ошибкой состояние сохраняется. Фокус после нажатия остаётся на кнопке; Enter и Space не отправляют форму (`type="button"`).
- Зона нажатия — стандартная `mat-icon-button` (40 px, зона 48 px), в Tab-порядке сразу после своего поля.
- **Подсказка под новым паролем** (details «Password», сброс «New password», диалог «New password»; у подтверждения и текущего пароля подсказки нет): `<mat-hint>` «At least 8 characters. A phrase of several words works well.»; при ошибке поля Material заменяет её на `mat-error`. Подсказка связывается с полем через `aria-describedby` (Material делает это сам) и читается при фокусе.
- Ошибки поля: обязательность «{Поле} is required» — по прежним правилам; минимум «Password must be at least 8 characters»; максимум 128 «Max 128 characters»; подтверждение — «Please confirm your password» / «Passwords do not match» (для сброса и смены — «Please confirm your new password»).

### Смена пароля: меню и диалог
**Меню аватара** (п. 10.9): новый пункт `mat-menu-item` над «Sign out» — иконка `lock` + «Change password». Выбор пункта открывает диалог по п. 10.6. Открывает его `MainLayout` (там `DIALOG_PROVIDERS`), header только сообщает о выборе: он общий с `AuthLayout`, и импорт диалога в нём утяжелил бы страницы входа.

```
┌ Change Password ──────────────────┐   ширина 90vw, max 400 px
│ [ Current password*         (eye)]│
│ [ New password*             (eye)]│
│ At least 8 characters. A phrase   │
│ of several words works well.      │
│ [ Confirm new password*     (eye)]│
│ (область ошибки: пусто)           │
│                 [Cancel] [Change] │
└───────────────────────────────────┘
```
Заголовок — Title Case, как у остальных диалогов («Change Password»); пункт меню — sentence case, как «Sign out» (расхождение 15 уже описано). Кнопки: `Cancel` слева, `Change` справа — одно слово, как «Add»/«Save»; результат называется тем же глаголом в snackbar. Форма `id="change-password-form"`, кнопка вне `<form>` связана `form="change-password-form"`, `disabledInteractive`. Верстка полей — как в диалоге категории (`dialog-form-content`, `flex flex-col gap-2` на форме).

| Состояние | Что видно / доступно |
|---|---|
| default | три пустых поля, «Change» `aria-disabled`; фокус на «Current password» |
| сохранение | оверлей-спиннер (п. 10.6, видим через 200 мс), поля `readonly`, `disableClose`, «Cancel» disabled, «Change» `aria-disabled`; sr-only статус «Changing password…» |
| `CURRENT_PASSWORD_INVALID` | `mat-error` «Current password is incorrect» на первом поле, фокус в него; диалог открыт; поле не очищается |
| `PASSWORD_TOO_COMMON` / `PASSWORD_PERSONAL` | `mat-error` на «New password» (тексты как на details), фокус в поле |
| `LOGIN_LOCKED` | область ошибки: «Too many failed attempts. Try again in {N} min.» |
| `PASSWORD_DISABLED` | область ошибки: «Sign-in is disabled after too many failed attempts. Sign out and reset your password to continue.» |
| `RATE_LIMITED` | область ошибки: «Too many requests. Try again in {N} min.» |
| сбой сети / `500` | область ошибки: «Failed to change password. Please try again.» |
| успех | диалог закрыт, snackbar «Password changed. Other devices were signed out» (5 с) |
| потеря сессии (`401` -> refresh не удался) | диалог закрывается при уходе на `/auth/login` (его закрывает `MainLayout`, см. [app-shell.md](app-shell.md)), там snackbar «Your session has expired. Please sign in again.» |

Запрос меняет refresh-cookie, поэтому идёт под тем же замком вкладок, что и `/refresh` (см. «Несколько вкладок»): иначе ответ параллельного `/refresh` соседней вкладки мог бы записать поверх новой cookie уже отозванную. На `401` (истёк access-токен) замок сначала освобождается, затем обычный порядок: `/refresh` и один повтор. Потолок ожидания ответа — 20 с, после него текст сбоя сети.

Фокус: при открытии — на «Current password»; после закрытия (отмена, Esc, успех) — на кнопку-аватар. Явно передать `restoreFocus` с элементом аватара: диалог открывается из пункта меню, а он к моменту закрытия уничтожен, и фокус по умолчанию упал бы на `body`. Поведение ошибок и Enter — по общим правилам; область ошибки — вне прокручиваемого content (п. 10.3).

### Тексты ошибок (по `code` API)
| Код | Где | Текст | Место |
|---|---|---|---|
| `LOGIN_LOCKED` | login | Too many failed attempts. Try again in {N} min or reset your password. | область ошибки |
| `LOGIN_LOCKED` | смена пароля | Too many failed attempts. Try again in {N} min. | область ошибки диалога |
| `PASSWORD_DISABLED` | login | Sign-in is disabled after too many failed attempts. Reset your password to continue. | область ошибки |
| `PASSWORD_DISABLED` | смена пароля | Sign-in is disabled after too many failed attempts. Sign out and reset your password to continue. | область ошибки диалога |
| `RATE_LIMITED` | везде | Too many requests. Try again in {N} min. | область ошибки |
| `CODE_HOURLY_LIMIT` | email, Resend | Too many codes requested for this email. Try again in {N} min. | область ошибки |
| `CODE_COOLDOWN` | email, Resend | текста нет: переход на verify / кулдаун; на Resend — статус для скринридера | — |
| `invalid` | verify | Code is incorrect or expired | `mat-error` поля кода |
| `attempts_exceeded` | verify | Too many attempts — request a new code | `mat-error` поля кода |
| `PASSWORD_TOO_COMMON` | details, сброс, смена | This password is too common. Choose another one | `mat-error` нового пароля |
| `PASSWORD_PERSONAL` | details, сброс, смена | Password is based on your name, email or "Gravis". Choose another one | `mat-error` нового пароля |
| `CURRENT_PASSWORD_INVALID` | смена пароля | Current password is incorrect | `mat-error` текущего пароля |
| `RESET_TOKEN_INVALID` | сброс | Reset expired, please request a new code | snackbar (ошибка) + переход |
| `EMAIL_NOT_VERIFIED` | details | Verification expired, please confirm your email again | snackbar (ошибка) + переход |

Нетипизированный сбой: «Failed to {send verification code | send reset code | verify code | create account | change password}» в области ошибки формы; в диалоге — «Failed to change password. Please try again.».

### Snackbar
| Когда | Текст | Вид |
|---|---|---|
| успешный сброс, переход на `/auth/login` | Password changed. Sign in with your new password | `success`, 5 с |
| успешная смена пароля, диалог закрыт | Password changed. Other devices were signed out | `success`, 5 с |
| успешная регистрация | Account created successfully | `success`, 5 с (как сейчас) |
| `RESET_TOKEN_INVALID` | Reset expired, please request a new code | `error`, без автозакрытия |
| `EMAIL_NOT_VERIFIED` | Verification expired, please confirm your email again | `error`, без автозакрытия (как сейчас) |
| refresh не удался на `401` | Your session has expired. Please sign in again. | `error`, без автозакрытия |

### Фокус и объявления
| Событие | Куда уходит фокус | Что объявляется |
|---|---|---|
| Переход на шаг (в т. ч. «Back», кроме первой навигации) | `<h1>` нового шага | заголовок; `<title>` обновлён |
| Отправка невалидной формы | первое невалидное поле | ошибка поля через `aria-describedby` |
| Ошибка запроса, привязанная к форме | остаётся на основной кнопке | область `role="alert"` (один раз) |
| Ошибка, привязанная к полю (`invalid`, `attempts_exceeded`, слабый пароль, неверный текущий пароль) | в это поле | `mat-error` через `aria-describedby`, без `role="alert"` |
| Показ/скрытие пароля | остаётся на кнопке | «pressed» / «not pressed» |
| «Resend code» нажата | остаётся на кнопке | «Code sent» (status) |
| Кулдаун закончился | не двигается | «You can request a new code now» (status) |
| Открытие диалога смены пароля | поле «Current password» | заголовок диалога, затем поле |
| Закрытие диалога | кнопка-аватар | snackbar (при успехе) сам объявляется Material |
| Переход после сброса пароля | `<h1>` логина | snackbar «Password changed. Sign in with your new password» |

Reflow: при 320 px и зуме 200 % горизонтального скролла нет; подсказка и сообщения об ошибках переносятся; подписи кнопок не обрезаются. Контраст — по токенам (`error-700`, `on-surface`, `text-secondary`), новых цветов нет.

## Контракт API
Запросы относительные (`/api/...`), см. [api-proxy.md](api-proxy.md). Тело проходит zod: email = `z.string().trim().toLowerCase().pipe(z.email())` (пробелы вокруг email обрезаются до валидации формата, 400 не дают). Ошибка — `{ error, code? }`: `code` есть там, где портал выбирает по нему поведение.

Базовый путь `/api/auth`:

| Метод | Путь | Тело | Успех | Ошибки |
|---|---|---|---|---|
| POST | `/send-code` | `{ email }` | `200 { success: true }` для любого валидного email. Email занят — уходит письмо «аккаунт уже есть», а не код | `400` validation; `429` с `code`: `CODE_COOLDOWN` (60 с на email), `CODE_HOURLY_LIMIT` (5 в час на email), `RATE_LIMITED` (5 / 15 мин / IP); везде `Retry-After` |
| POST | `/verify-code` | `{ email, code }`, `code` = `^\d{6}$` | `200 { verified: true, verificationToken }` (64 hex, одноразовый) или `200 { verified: false, reason }`, `reason` = `invalid` (неверный или истёкший) \| `attempts_exceeded`. На код — 5 проверок, верная тоже засчитывается; подтверждённую запись неверные коды не стирают | `400` validation; `429 RATE_LIMITED` (10 / 15 мин / IP) |
| POST | `/register` | `{ email, firstName (1–50, trim), lastName (1–50, trim), password, verificationToken }` | `201 { token, user: { id, email, firstName, lastName } }` + cookie | `400 EMAIL_NOT_VERIFIED`; `400 PASSWORD_TOO_COMMON`; `400 PASSWORD_PERSONAL`; `409 { error: "Email already registered" }`; `400` validation; `429 RATE_LIMITED` |
| POST | `/login` | `{ email, password }` | `200 { token, user }` + cookie | `401 { error: "Invalid credentials" }` (и для неизвестного email, и для неверного пароля); `429 LOGIN_LOCKED` + `Retry-After`; `403 PASSWORD_DISABLED`; `400`; `429 RATE_LIMITED` (10 / 15 мин / IP) |
| POST | `/refresh` | пусто; токен из cookie | `200 { token, user }` + новая cookie (ротация) | `401` (нет cookie, токен неизвестен, истёк, использован повторно, сессия завершена); `403` (чужой `Origin`); `429 RATE_LIMITED` (60 / 15 мин / IP) |
| POST | `/logout` | пусто; cookie | `200 { success: true }`; cookie очищается. Без cookie или с неизвестной — тоже успех | `403` (чужой `Origin`); `429 RATE_LIMITED` (60 / 15 мин / IP) |
| POST | `/password-reset/*` | — | см. [password-reset.md](password-reset.md) | — |

Смена пароля, нужен `Authorization: Bearer`:

| Метод | Путь | Тело | Успех | Ошибки |
|---|---|---|---|---|
| POST | `/api/account/password` | `{ currentPassword, newPassword }` | `200 { token, user }` + новая cookie | `400 CURRENT_PASSWORD_INVALID`; `400 PASSWORD_TOO_COMMON`; `400 PASSWORD_PERSONAL`; `429 LOGIN_LOCKED`; `403 PASSWORD_DISABLED`; `401`; `429 RATE_LIMITED` (10 / 15 мин / IP) |

- Путь вне `/api/auth/`, потому что interceptor портала не ставит Bearer на `/api/auth/*`. Неверный текущий пароль — `400`, а не `401`: на `401` interceptor запустил бы refresh и повторил запрос.
- У каждого эндпоинта свой счётчик по IP, чтобы неудачные входы не расходовали лимит `logout`.

**Пароль**
- 8–128 символов, считаются Unicode code points после нормализации NFC; правил состава нет. NFC применяется и при установке, и при проверке. Правила действуют только при установке: существующие пароли продолжают работать.
- Чёрный список: локальный набор популярных и утёкших паролей (`PASSWORD_TOO_COMMON`).
- Личные слова (`PASSWORD_PERSONAL`): пароль, если оставить в нём только буквы и не учитывать регистр, целиком состоит из слов: `gravis`, email, его локальная часть, имя, фамилия (одно слово или сочетание). «Gravis2026!» отклоняется, «gravis blue river» — нет: NIST требует сравнивать пароль целиком, а не искать в нём подстроки.
- Хеш — argon2id (m=19 MiB, t=2, p=1). Старый bcrypt-хеш при успешном входе пересчитывается.
- Вход с неизвестным email проверяет пароль по фиктивному хешу, чтобы время ответа не выдавало наличие аккаунта.

**Сессия и токены**
- `Session` — запись на каждый вход: срок 30 дней от входа, ротация его не продлевает; 7 дней без активности тоже завершают сессию (env `SESSION_ABSOLUTE_DAYS`, `SESSION_IDLE_DAYS`).
- Access: JWT HS256 `{ userId, email, sid, typ: 'access', iss, aud, exp }`, TTL `JWT_ACCESS_TTL` (`15m`), в портале только в памяти (`AuthService.token`). API на каждом запросе проверяет, что сессия `sid` существует и не истекла, поэтому выход, сброс и смена пароля действуют сразу, а не через 15 минут.
- Refresh: 40 случайных байт hex, в БД sha256, привязан к `Session`. Ротация атомарная: повторно предъявленный токен завершает сессию.
- Смена пароля завершает все сессии, включая текущую, и открывает новую для этого устройства (ASVS 7.2.4: новый токен после повторной проверки пароля). Для пользователя это выглядит как «остался в аккаунте».
- Cookie: `httpOnly`, `SameSite=Lax`, `Path=/`; в production имя `__Host-refreshToken` и `Secure`, в dev — `refreshToken`. `/refresh` и `/logout` требуют `Origin`, равный origin из `PORTAL_URL`.
- `verificationToken` и `resetToken` хранятся только в памяти портала.

## Критерии приёмки
- [ ] `/auth/register/verify` без введённого email (после перезагрузки страницы `pendingEmail` пуст) редиректит на `/auth/register/email` (`pendingEmailGuard`).
- [ ] На шаге email кнопка «Send code» disabled при пустом/невалидном email; при валидном вызывает `POST /send-code` с `{ email }` и ведёт на `/auth/register/verify`.
- [ ] На шаге verify неполный код или не цифры (6 цифр в регистрации, 8 в сбросе) блокируют «Verify»; `{ verified: false }` оставляет на шаге, ставит ошибку на поле кода и фокус в него (без `role="alert"`): «Code is incorrect or expired» для `invalid`, «Too many attempts — request a new code» для `attempts_exceeded`; `{ verified: true, verificationToken }` сохраняет токен в памяти и ведёт на `/auth/register/details`.
- [ ] `/auth/register/details` без `emailVerified` (в т.ч. после перезагрузки) редиректит на `/auth/register/verify`, если есть `pendingEmail`, иначе на `/auth/register/email` (`emailVerifiedGuard`). Шаг verify требует только `pendingEmail`.
- [ ] `verificationToken` хранится только в памяти (не в `localStorage`/`sessionStorage`), уходит в теле `register`, очищается после успешной регистрации, в `clearSession()`, при новом `send-code` и при Back с details.
- [ ] `register` с `400 EMAIL_NOT_VERIFIED`: snackbar «Verification expired, please confirm your email again» (без автозакрытия), токен сброшен, переход на `/auth/register/email`.
- [ ] На шаге details «Create account» disabled, пока: пустое поле, password короче 8 или длиннее 128 символов (code points), firstName/lastName > 50 или состоят из пробелов, пароли не совпадают.
- [ ] `PASSWORD_TOO_COMMON` и `PASSWORD_PERSONAL` (регистрация, сброс, смена): ошибка с причиной на поле нового пароля и фокус в нём, снимается правкой поля.
- [ ] Успешный `register` сохраняет `token` в памяти и `user` в `localStorage['gravis.user']`, очищает `pendingEmail`, ведёт на `/category`.
- [ ] `register` с ответом `409` показывает `Email already registered` inline (`role="alert"`) и остаётся на странице.
- [ ] Login: пустой пароль или невалидный email блокируют кнопку; `401` показывает `Invalid credentials` inline; успех ведёт на `/category`.
- [ ] Login с `429 LOGIN_LOCKED`: inline «Too many failed attempts. Try again in N min or reset your password.», N = `Retry-After` в минутах с округлением вверх; кнопка Log in не блокируется. `403 PASSWORD_DISABLED`: «Sign-in is disabled after too many failed attempts. Reset your password to continue.»
- [ ] Back с каждого шага ведёт по таблице из раздела «Назад» и не зависит от истории браузера; email подставлен; с details сбрасывает подтверждение.
- [ ] «Resend code»: 60 с недоступна и показывает отсчёт, затем шлёт `send-code`; отсчёт не объявляется скринридером посекундно, объявляются отправка и повторная доступность.
- [ ] «Send code» на шаге email с тем же адресом во время кулдауна ведёт на verify без запроса, отсчёт продолжается; `429 CODE_COOLDOWN` ведёт туда же с отсчётом из `Retry-After`; `CODE_HOURLY_LIMIT` и `RATE_LIMITED` — inline-ошибка на месте.
- [ ] Поле пароля (login, details, сброс, смена): кнопка показа имеет постоянное имя «Show …» (по объекту: «Show password», «Show new password confirmation» и т. д.) и `aria-pressed`, переключает `type` между `password` и `text`, имеет `type="button"` (не отправляет форму), фокус остаётся на ней; вставка работает; `autocomplete` = `current-password` / `new-password`; начальное состояние — пароль скрыт.
- [ ] Под полем нового пароля (details, сброс, смена) есть подсказка «At least 8 characters. A phrase of several words works well.»; у подтверждения и текущего пароля её нет.
- [ ] `RATE_LIMITED` и `CODE_HOURLY_LIMIT` показывают в области `role="alert"` «Too many requests. Try again in {N} min.» и «Too many codes requested for this email. Try again in {N} min.»; N = `max(1, ceil(Retry-After / 60))`.
- [ ] Verify: подзаголовок регистрации «Enter the 6-digit code from the email we sent to {email}» не утверждает, что код пришёл; «Resend code» — `type="button"`, в кулдауне `aria-disabled="true"`, фокус с неё не уходит; после успешной повторной отправки поле кода очищено, статус «Code sent»; `CODE_COOLDOWN` на самой кнопке запускает отсчёт из `Retry-After` без навигации; по окончании статус «You can request a new code now».
- [ ] «Back» — кнопка `type="button"` над заголовком, рядом «Step N of 3»; во время запроса `aria-disabled`; на `/auth/login` нет ни её, ни номера шага; «Forgot password?» стоит под полем пароля справа, в Tab-порядке после кнопки показа пароля.
- [ ] Заголовок крупнее и жирнее подзаголовка, подзаголовок — обычным весом и цветом `text-secondary`; «Create one» — ссылка внутри подзаголовка логина.
- [ ] На verify «Resend code» стоит непосредственно слева от «Verify» в одном ряду, в том числе на 320 px; основная кнопка остальных шагов — во всю ширину полей.
- [ ] Краёв колоды под карточкой столько, сколько осталось шагов; у `h1` шага описание «Step N of 3».
- [ ] Смена пароля: пункт «Change password» в меню аватара открывает диалог; успех закрывает его, обновляет access-токен в памяти, показывает snackbar «Password changed. Other devices were signed out» и возвращает фокус на кнопку-аватар; `CURRENT_PASSWORD_INVALID` — `mat-error` «Current password is incorrect» на поле текущего пароля с фокусом в нём, диалог открыт, `/refresh` не вызывается; во время запроса диалог не закрывается по Esc и клику по фону.
- [ ] Смена пароля с истёкшим access-токеном: `401` -> один `/refresh` -> повтор, без взаимной блокировки на замке вкладок; пока запрос в пути, `/refresh` из другой вкладки ждёт.
- [ ] Enter в любом поле валидной формы отправляет её; на невалидной — запроса нет; двойная отправка даёт один запрос.
- [ ] Кнопка действия не `disabled`: при невалидной форме и во время запроса у неё `aria-disabled="true"`, фокус сохраняется.
- [ ] Ошибки запроса видны в области `role="alert"` на странице (не в snackbar); новая отправка её очищает.
- [ ] На шаге details при несовпадении паролей у confirmPassword `aria-invalid="true"` и виден «Passwords do not match».
- [ ] У каждой страницы-шага есть `<h1>` (название шага) и свой `<title>`.
- [ ] Высота карточки `/auth/*` и положение кнопки действия не меняются при ошибках: на всех семи карточках (`login`, `register/email`, `reset/email`, `register/verify`, `reset/verify`, `register/details`, `reset/password`) на 320 и 1280 px высота одна и та же без ошибок, при ошибке последнего поля и при ошибке формы «Invalid credentials» / «Failed to …» / «Too many requests. Try again in {N} min.» (на 320 px и «Too many codes requested…»); числа — таблица «Высота карточки».
- [ ] Сообщение, не помещающееся в зону (`LOGIN_LOCKED`, `PASSWORD_DISABLED` на 1280 px; `PASSWORD_DISABLED` на 320 px; увеличенный шрифт), растит карточку, текст виден целиком, зазор до следующего элемента не меньше 8 px, у области ошибки нет `overflow: hidden` и фиксированной высоты.
- [ ] Подсказка нового пароля и ошибка поля (до двух строк) на 320 и 1280 px не меняют высоту карточки и не упираются в метку подтверждения.
- [ ] Постоянный `<p role="alert">` остаётся в DOM пустым без padding; ошибка объявляется один раз; ошибки поля по-прежнему `mat-error` с `aria-describedby`.
- [ ] Access-токен не пишется в `localStorage`/`sessionStorage`.
- [ ] При старте (`init()`) устаревший ключ `localStorage['gravis.token']` (старая версия портала) удаляется безусловно — и при успешном, и при неудачном refresh; `gravis.user` это не затрагивает.
- [ ] Старт приложения: при `POST /refresh` = 200 пользователь остаётся на защищённой странице после перезагрузки; при 401 — редирект на `/auth/login`.
- [ ] `authGuard`: без токена переход на `/category` -> `/auth/login`. `publicGuard`: с токеном переход на `/auth/login` -> `/category`.
- [ ] Interceptor добавляет `Authorization: Bearer` ко всем запросам, кроме URL с `/api/auth/`.
- [ ] 401 на защищённом запросе -> один `POST /refresh`, исходный запрос повторяется с новым токеном; три параллельных 401 дают ровно один refresh.
- [ ] Неудачный refresh: `clearSession()`, переход на `/auth/login`, исходный запрос завершается ошибкой; при `401` — snackbar «Your session has expired. Please sign in again.», при старте приложения — без него.
- [ ] Две вкладки, одновременно вызвавшие refresh, обе остаются в аккаунте: запросы идут по очереди под `navigator.locks`.
- [ ] Refresh успешен, но повторный запрос упал (500, 404, повторный 401): ошибка уходит вызывающему как есть, сессия и новый токен остаются, редиректа на `/auth/login` и второго `/refresh` нет.
- [ ] Sign out: вызывается `POST /logout`, после ответа (успех или ошибка) локальная сессия очищена и браузер ушёл на `/auth/login`; повторный запуск приложения не восстанавливает сессию.
- [ ] Sign out, затем «Назад» в браузере (и ещё раз «Назад»): открывается страница входа, а не прежняя страница с аватаром «?».
- [ ] Страница приложения восстановлена из back/forward cache: без сессии — перезагрузка; с сессией — ничего не происходит; на `/auth/*` — ничего не происходит.
- [ ] Sign out: если header закрылся, пока `POST /logout` в пути, запрос не отменяется; после ответа — та же очистка и перезагрузка на `/auth/login`.
- [ ] API: `refresh` с уже использованным токеном возвращает `401` и завершает сессию: её новый refresh- и access-токен тоже отвечают `401`. Из двух параллельных `refresh` с одним токеном успешен не больше чем один.
- [ ] API: после `logout` access-токен этой сессии сразу отвечает `401`, другая сессия того же пользователя работает.
- [ ] API: через 30 дней после входа `refresh` отвечает `401`, даже если ротация шла всё время; через 7 дней без активности — тоже.
- [ ] API: токен с другим `alg`, `iss`, `aud` или `typ` либо без `sid` -> `401`.
- [ ] API: `refresh` и `logout` без `Origin` или с чужим -> `403`.
- [ ] API: 6-я неудача подряд блокирует вход на 1 мин, каждая следующая удваивает срок до 60 мин; верный пароль во время блокировки -> `429`; 100-я неудача -> `403 PASSWORD_DISABLED`. Ответы для существующего и несуществующего email одинаковы. Параллельные запросы не дают лишних проверок.
- [ ] API: успешный вход со старым bcrypt-хешем сохраняет argon2id-хеш, повторный вход работает.
- [ ] API: пароль из 64 кириллических символов работает, а с изменённым последним символом отклоняется (нет обрезки).
- [ ] API: `account/password` меняет пароль, завершает остальные сессии, отдаёт рабочий новый токен, отправляет письмо; неверный текущий пароль увеличивает счётчик блокировки.
- [ ] API: `send-code` на занятый email отвечает как на свободный, уходит письмо «аккаунт уже есть».
- [ ] API: `register` без предшествующего `verify-code` (`verified: true`) либо без/с неверным `verificationToken` -> `400` (`Validation failed` или `Email not verified`).

## Статус и расхождения
**В коде сейчас:** регистрация в 3 шага и восстановление пароля в 4 шага на общих компонентах email/verify, вход (показ пароля, «Forgot password?», тексты блокировки и лимитов), «Back», «Resend code» с отсчётом, сообщение об истёкшей сессии, выход, смена пароля из аккаунта (пункт меню и диалог), refresh с ротацией под замком вкладок, guard-ы и interceptor-ы.

Портал сделан в три PR:

| PR | Что добавляет | Статус |
|---|---|---|
| P1 | Относительный `/api` через прокси, Web Locks для refresh, заголовки безопасности | смержен |
| P2 | Back, Resend code, восстановление пароля, показ пароля, сообщения о блокировке и истёкшей сессии | смержен |
| P3 | Диалог смены пароля, общий замок вкладок для запросов, меняющих refresh-cookie | смержен |

API: PR A1–A3, состав и статус — в `gravis-api/docs/asvs-auth.md`.

- **Выкатка была одна** (2026-12-15), после всех PR: портал и API сменили контракт одновременно, всем пользователям нужно один раз войти заново. Поэтому ветка портала «старый API без `verificationToken`» в P2 удалена: `emailVerified` как отдельного факта нет, шаг details открывает наличие токена.
- **Состояние флоу** (`services/auth-flow.ts`, `AuthFlowService`): раздельно для регистрации и сброса — адрес, токен, метка конца кулдауна и «черновик» поля email; общий для кодов запрос `sendCode`/`verifyCode` с `flow`. Тексты ошибок по `code` — `services/auth-errors.ts`, правила форм и проверка длины пароля — `services/auth-forms.ts`, кнопка показа пароля — `components/password-toggle/`; диалог смены пароля берёт их же.
- **Замок вкладок** (`services/auth-lock.ts`): запрос с меткой `UNDER_AUTH_LOCK` оборачивает `authLockInterceptor`. Он стоит после `authInterceptor` (`services/auth-interceptors.ts`), поэтому держит замок только на время самого запроса; при обратном порядке `401` привёл бы к взаимной блокировке с `/refresh`.
- **Сообщение об истёкшей сессии** показывает страница логина: interceptor лишь поднимает флаг `AuthService.sessionExpired` (его грузит initial-чанк, а snackbar — ленивый). Флаг ставится только при `401` от `/refresh`; таймаут, сетевой сбой и старт приложения без cookie его не ставят.
- **Внешний вид** переделан после выкатки (2026-12-15): общая карточка `app-auth-card` вместо `mat-card`, «Back» и номер шага над заголовком, «Resend code» в ряду с «Verify», кнопки названы по действию (были «Next» и «Finish»). Запросы, guard-ы и состояние флоу не менялись.
- Что спека оставила открытым и как решено в P2: во время повторной отправки кода «Verify» и «Back» тоже `aria-disabled`; «Sending…» на кнопке «Resend code» — `aria-hidden` с тем же `sr-only` именем «Resend code»; пустой `Retry-After` в тексте ошибки превращается в «Try again later», а не «in NaN min»; email на «Create one» с логина не переносится (спека описывает только «Forgot password?»).
- **Периодического refresh нет**: `/refresh` вызывается при старте и после `401`.
- **409 на `register`** возможен только при гонке двух регистраций одного адреса: код для занятого email не отправляется, без `verificationToken` до проверки не дойти.
- `email` флоу и токены — только в памяти: перезагрузка на шаге verify возвращает на шаг email, на шаге details подтверждение теряется.
- Выход делает `window.location.href = '/auth/login'` (полная перезагрузка), а не `router.navigate`, чтобы сбросить in-memory сторы.
- `localStorage['gravis.user']` — только кэш для UI (имя в header), не источник авторизации.
- **Сознательно нет** MFA, списка активных сессий, смены email и удаления аккаунта. Минимум пароля 8, а не 15 по NIST. Обоснования — `gravis-api/docs/asvs-auth.md`, «Отступления».

## Связанные файлы
Портал: `src/app/services/{auth.ts,auth-flow.ts,auth-errors.ts,auth-forms.ts,countdown.ts,auth.guards.ts,auth.interceptor.ts,auth-lock.ts,auth-interceptors.ts}`, `app.config.ts` (`provideAppInitializer`), `app.routes.ts`, `components/{auth-layout,auth-card,main-layout,header,password-toggle,change-password-dialog}/`, `pages/auth/{login,auth-email,auth-verify,register-details,reset-password}/`.
API: `src/routes/{auth,account}.routes.ts`, `controllers/{auth,account}.controller.ts`, `services/{auth.service,session,password,password-policy,password-change,login-attempts,verification-codes}.ts`, `services/email/*`, `middleware/{validate,auth,origin,rate-limit,error-handler}.ts`, `models/{user,session,refresh-token,verification-code}.model.ts`, `config/env.ts`.
