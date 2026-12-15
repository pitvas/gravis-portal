# Карточки

## Цель
Внутри категории пользователь ведёт набор карточек «термин — определение — заметки»: просматривает их адаптивной сеткой, добавляет, редактирует и удаляет.

## Пользовательский сценарий
1. Из списка категорий пользователь переходит на `/category/:id/cards`; загружаются карточки этой категории.
2. «Add Card» -> модалка (Title, Definition, Notes) -> Add -> пока идёт запрос, модалка закрыта оверлеем со спиннером; после успеха закрывается, карточка появляется в сетке, snackbar «Card added successfully». При ошибке модалка остаётся открытой с введёнными значениями и сообщением «Failed to add card. Please try again.».
3. Иконка `edit` (верхний правый угол, левее удаления) -> та же модалка (заголовок «Edit Card», Save, поля предзаполнены) -> то же поведение сохранения, snackbar «Card updated successfully»; при ошибке — «Failed to update card. Please try again.» в модалке.
4. Иконка `delete_outline` (верхний правый угол) -> подтверждение «Are you sure you want to delete "{title}"?» -> snackbar «Card deleted successfully».
5. «Show Notes» раскрывает заметки под карточкой (аккордеон), «Hide Notes» сворачивает.
6. Ошибка добавления/редактирования показывается в самой модалке (inline, см. UI), snackbar нет. Ошибка удаления: snackbar «Failed to delete card» (`NotifyService.error`: не закрывается сам, `assertive`, «Close»). Успешные snackbar — 5 с.
7. Кнопка Play — см. [play-mode.md](play-mode.md).

## UI
- Заголовок «Cards»; справа кнопки Play (зелёная, тёмный текст, с меню; `aria-disabled` и тултип с причиной при < 10 карточек; подробности — [play-mode.md](play-mode.md)) и «Add Card» (фиолетовая; disabled при loading/error; иконка «плюс» `aria-hidden`).
- Сетка (`<ul role="list">`, карточка — `<li class="min-w-0">`) `grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4`: 3 в ряд на `lg` (>=1024 px), 2 на `md`, 1 на мобильном.
- Карточка: `title` — `h2` жирным (`font-bold`, `pr-20`, чтобы не залезать под иконки), ниже `definition` обычным шрифтом; иконки `edit` и `delete_outline` абсолютно позиционированы справа сверху (edit левее), но в DOM идут после заголовка и definition. Длинный текст (title, definition, notes) переносится: `break-words` + `overflow-wrap: anywhere`; на 320 px нет горизонтального скролла.
- Notes: кнопка «Show Notes / Hide Notes» (`type="button"`, иконка `expand_more`/`expand_less`, `min-h-6`, `aria-expanded`, `aria-controls` на блок заметок; блок всегда в DOM с `hidden`, чтобы id существовал) под разделителем **показывается только если `notes` непустые**; раскрытое состояние — `signal<Set<cardId>>` (`expandedCards`), сбрасывается при смене категории; можно раскрыть несколько карточек одновременно.
- Состояния: loading (спиннер), error (Retry, `type="button"`), empty («No cards yet. Click "Add Card" to create one.»), сетка — всё в контейнере `tabindex="-1"`, переживающем смену состояний. Постоянный `aria-live` регион: «Loading cards», «1 card loaded» / «N cards loaded», «No cards yet», «Could not load cards»; текст меняется только при смене статуса загрузки, а не при add/delete. У иконок `aria-label` «Edit card {title}» / «Delete card {title}».
- **Фокус**: после успешного удаления — на «Edit» следующей карточки (если удалена последняя — предыдущей), при пустом списке — на «Add Card»; после Retry — на контейнер результата.
- `AddCardDialog` (`90vw`, max `500px`): Title (input, required), Definition (textarea, 3 строки, required), Notes (textarea, 2 строки, необязательно). Поля внутри `<form (ngSubmit)>`, без `placeholder`, `autocomplete="off"`. Валидация как на сервере: title — `required`, не только пробелы, ≤100; definition — `required`, не только пробелы, ≤500; notes — ≤500; `mat-error` на каждый случай, счётчики `mat-hint` «n/100», «n/500», «n/500». Add/Save — `type="submit"` (`form="card-form"`) с `disabledInteractive`: выглядит disabled при невалидной форме, но Enter на невалидной форме помечает поля и фокусирует первое невалидное, на валидной — запускает сохранение; Enter в textarea — перенос строки. Один компонент на создание и правку: `MAT_DIALOG_DATA: AddCardDialogData { card?: Card; save: (card) => Observable }`, режим правки — по наличию `card`. Валидность/значение — через `toSignal`.
  - **Сохраняет сам диалог**: страница передаёт `save` (вызов `CardsService` с `categoryId`, зафиксированным на момент отправки, + `tap` с обновлением стора через `ownsStore()` и `notify.success`), диалог подписывается и вызывает `dialogRef.close(card)` только после успешного ответа. Уничтожение диалога/страницы прекращает приём новых отправок, но уже отправленную запись не отменяет; ответ после закрытия диалога его состояние не трогает.
  - **Во время запроса** (`isSaving`): поверх всей модалки оверлей `.dialog-saving-overlay` с `mat-progress-spinner` (indeterminate, 40 px, `aria-hidden` (о сохранении сообщает `role=status`)), проявляется через 200 мс (fade-in 150 мс; при `prefers-reduced-motion` без плавности), клики перехватывает сразу. Поля `readonly`, submit `disabledInteractive` + guard (второй запрос не уходит), Cancel `disabled`, `dialogRef.disableClose = true`, фокус на месте; постоянный sr-only `role="status"` пишет «Saving…».
  - **При ошибке**: диалог открыт, значения сохранены, `disableClose` снят, постоянный `<p role="alert">` между `mat-dialog-content` и кнопками (вне прокрутки, виден всегда; пустой не занимает высоты) с «Failed to add card. Please try again.» / «Failed to update card. Please try again.»; сбрасывается при изменении полей и при новой отправке. Snackbar для add/edit нет.
- Подтверждение удаления — `ConfirmDialog` с `role="alertdialog"` и `aria-describedby` на сообщение, красная Delete (см. [categories.md](categories.md)).
- Переход между категориями: компонент переиспользуется, поэтому `paramMap` подписан, а не `snapshot`; при смене id стор очищается и грузится заново.

## Контракт API
Все ручки требуют `Authorization: Bearer`. Схема тела для POST и PUT одинакова: `{ title: string (trim, 1–100), definition: string (1–500, без trim), notes?: string (<=500, по умолчанию '') }`.

| Метод | Путь | Тело | Успех | Ошибки |
|---|---|---|---|---|
| GET | `/api/cards/:categoryId` | — | `200 { [cardId]: { title, definition, notes } }` (пусто: `{}`). Для несуществующей/чужой категории — тоже `200 {}`. С `?q=` — только подходящие, см. [search.md](search.md) | `400 Invalid id` / validation (`q`); `401` |
| POST | `/api/cards/:categoryId` | `{ title, definition, notes? }` | `201 { id, title, definition, notes }` | `404 { error: "Category not found" }` (нет категории или не принадлежит юзеру); `400` validation / `Invalid id`; `401` |
| PUT | `/api/cards/:categoryId/:cardId` | `{ title, definition, notes? }` | `200 { id, title, definition, notes }` | `404 { error: "Card not found" }`; `400`; `401` |
| DELETE | `/api/cards/:categoryId/:cardId` | — | `200 { success: true }` | `404 { error: "Card not found" }`; `400 Invalid id`; `401` |

PUT — полная замена: отсутствующее `notes` обнуляется в `''`. Данные в Mongo: `Card { userId, categoryId, title (<=100), definition (<=500), notes (<=500), timestamps }`, индекс `{ userId, categoryId }`; все запросы фильтруются по `userId` + `categoryId`.

## Критерии приёмки
- [ ] Клик по категории на `/category` ведёт на `/category/{id}/cards` и вызывает `GET /api/cards/{id}`.
- [ ] Сетка рендерит по карточке на каждый ключ ответа; title в `font-bold`, definition ниже.
- [ ] Классы сетки: 1 колонка по умолчанию, 2 на `md`, 3 на `lg` (e2e: при ширине 1280 px три карточки в одном ряду).
- [ ] Add Card disabled при loading/error; Add в модалке disabled, пока Title или Definition пусты; Notes необязательно.
- [ ] Add вызывает `POST /api/cards/{categoryId}` с `{ title, definition, notes }`, диалог закрывается после успешного ответа, карточка появляется в сетке с id из ответа.
- [ ] Ошибка POST/PUT: диалог остаётся открытым, значения полей сохранены, в `role=alert` — «Failed to add|update card. Please try again.», стор не меняется, snackbar об ошибке нет; правка поля сбрасывает сообщение.
- [ ] Во время запроса: оверлей со спиннером, `disableClose === true`, Cancel disabled, поля readonly, статус «Saving…»; повторная отправка не шлёт второй запрос; после ответа/ошибки блокировки сняты.
- [ ] Редактирование: диалог предзаполнен значениями карточки, Save вызывает `PUT /api/cards/{categoryId}/{cardId}`, карточка обновляется без перезагрузки.
- [ ] Удаление: Cancel запроса не шлёт; Delete -> `DELETE`, карточка исчезает, snackbar успеха; при ошибке — «Failed to delete card», карточка остаётся.
- [ ] Иконка edit расположена левее иконки delete в правом верхнем углу карточки; в DOM `h2` и definition идут раньше кнопок.
- [ ] Карточки — `ul[role=list] > li`, заголовок — `h2`.
- [ ] Live-статус: «1 card loaded» / «N cards loaded»; add/delete текст региона не меняют.
- [ ] После удаления фокус на «Edit» соседней карточки (следующая, иначе предыдущая), при пустом списке — на «Add Card»; после Retry — на контейнере результата.
- [ ] «Show Notes»: `type="button"`, `aria-expanded` отражает состояние, `aria-controls` указывает на существующий блок.
- [ ] Диалог: title/definition из пробелов и превышение 100/500/500 невалидны (сообщения и счётчики в форме); Enter на валидной форме запускает сохранение (диалог закрывается после успеха), на невалидной — фокусирует первое невалидное поле.
- [ ] «Show Notes» раскрывает notes, повторный клик («Hide Notes») сворачивает; у карточки с пустым `notes` кнопки нет.
- [ ] При смене `:id` в URL (без пересоздания компонента) список старой категории очищается и грузится новый; запрос старой категории отменяется, её ответ в список не попадает.
- [ ] Ответ POST/PUT/DELETE, пришедший после ухода в другую категорию, не меняет стор текущей (`ownsStore`).
- [ ] Ошибка GET -> error-состояние с Retry; Retry перезапрашивает.
- [ ] API: POST в категорию другого пользователя -> 404; PUT/DELETE чужой карточки -> 404; title пустой/из пробелов/>100, definition пустое/>500, notes >500 -> 400.
- [ ] API: удаление категории удаляет все её карточки (см. [categories.md](categories.md)).

## Статус и расхождения
Реализовано (cards-page, edit-card, delete-card).
- Хранилище — MongoDB через API вместо `backend-mock/cards.json`; форма списка `{ cardId: { title, definition, notes } }` — без обёртки `{ cards: { categoryId: ... } }`, категория в пути URL.
- **«Show Notes» не всегда**: исходная спека — кнопка внизу каждой карточки; фактически только при непустых notes.
- **Контракт портал/API**: `definition` в API обязательно (min 1; тип `CardInput.definition?` в сервисе — опциональный, но zod его требует); портал тоже требует. Ограничения длины (100/500/500) и «не только пробелы» портал проверяет в форме так же, как API.
- После POST портал берёт поля из ответа; после PUT — из введённых значений формы (не из ответа).
- `GET` на чужую/несуществующую категорию отдаёт `200 {}` (а не 404), поэтому страница `/category/<мусор>/cards` покажет пустое состояние; невалидный ObjectId -> 400 -> error-состояние.
- Порядок карточек — по ключам `keyvalue` (≈ порядок создания); сортировки нет.
- Подтверждение удаления и snackbar — как в исходных спеках; общий `ConfirmDialog` с кнопкой «Delete».
- Нет пагинации.

## Связанные файлы
Портал: `src/app/pages/cards/`, `components/add-card-dialog/`, `components/confirm-dialog/`, `services/cards.ts`, `services/load-status.ts`.
API: `src/routes/cards.routes.ts`, `controllers/cards.controller.ts`, `services/cards.service.ts`, `models/card.model.ts`, `middleware/validate.ts` (`createCardSchema`, `updateCardSchema`).
