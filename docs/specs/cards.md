# Карточки

## Цель
Внутри категории пользователь ведёт набор карточек «термин — определение — заметки»: просматривает их адаптивной сеткой, добавляет, редактирует и удаляет.

## Пользовательский сценарий
1. Из списка категорий пользователь переходит на `/category/:id/cards`; загружаются карточки этой категории.
2. «Add Card» -> модалка (Title, Definition, Notes) -> Add -> карточка появляется в сетке, snackbar «Card added successfully».
3. Иконка `edit` (верхний правый угол, левее удаления) -> та же модалка (заголовок «Edit Card», Save, поля предзаполнены) -> snackbar «Card updated successfully».
4. Иконка `delete_outline` (верхний правый угол) -> подтверждение «Are you sure you want to delete "{title}"?» -> snackbar «Card deleted successfully».
5. «Show Notes» раскрывает заметки под карточкой (аккордеон), «Hide Notes» сворачивает.
6. Ошибка записи: snackbar «Failed to add|update|delete card» (действие «Close», 3 с).
7. Кнопка Play — см. [play-mode.md](play-mode.md).

## UI
- Заголовок «Cards»; справа кнопки Play (зелёная, с меню) и «Add Card» (фиолетовая; disabled при loading/error).
- Сетка `grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4`: 3 в ряд на `lg` (>=1024 px), 2 на `md`, 1 на мобильном.
- Карточка: `title` жирным (`font-bold`, `pr-20`, чтобы не залезать под иконки), ниже `definition` обычным шрифтом; иконки `edit` и `delete_outline` абсолютно позиционированы справа сверху (edit левее).
- Notes: блок «Show Notes / Hide Notes» (иконка `expand_more`/`expand_less`) под разделителем **показывается только если `notes` непустые**; раскрытое состояние — `signal<Set<cardId>>` (`expandedCards`), сбрасывается при смене категории; можно раскрыть несколько карточек одновременно.
- Состояния: loading (спиннер), error (Retry), empty («No cards yet. Click "Add Card" to create one.»), сетка. Постоянный `aria-live` регион; у иконок `aria-label` «Edit card {title}» / «Delete card {title}».
- `AddCardDialog` (`90vw`, max `500px`): Title (input, required), Definition (textarea, 3 строки, required), Notes (textarea, 2 строки, необязательно). Add/Save disabled при невалидной форме. Один компонент на создание и правку (`MAT_DIALOG_DATA = Card | null`). Ввод валидность/значение — через `toSignal`.
- Переход между категориями: компонент переиспользуется, поэтому `paramMap` подписан, а не `snapshot`; при смене id стор очищается и грузится заново.

## Контракт API
Все ручки требуют `Authorization: Bearer`. Схема тела для POST и PUT одинакова: `{ title: string (trim, 1–100), definition: string (1–500, без trim), notes?: string (<=500, по умолчанию '') }`.

| Метод | Путь | Тело | Успех | Ошибки |
|---|---|---|---|---|
| GET | `/api/cards/:categoryId` | — | `200 { [cardId]: { title, definition, notes } }` (пусто: `{}`). Для несуществующей/чужой категории — тоже `200 {}` | `400 Invalid id`; `401` |
| POST | `/api/cards/:categoryId` | `{ title, definition, notes? }` | `201 { id, title, definition, notes }` | `404 { error: "Category not found" }` (нет категории или не принадлежит юзеру); `400` validation / `Invalid id`; `401` |
| PUT | `/api/cards/:categoryId/:cardId` | `{ title, definition, notes? }` | `200 { id, title, definition, notes }` | `404 { error: "Card not found" }`; `400`; `401` |
| DELETE | `/api/cards/:categoryId/:cardId` | — | `200 { success: true }` | `404 { error: "Card not found" }`; `400 Invalid id`; `401` |

PUT — полная замена: отсутствующее `notes` обнуляется в `''`. Данные в Mongo: `Card { userId, categoryId, title (<=100), definition (<=500), notes (<=500), timestamps }`, индекс `{ userId, categoryId }`; все запросы фильтруются по `userId` + `categoryId`.

## Критерии приёмки
- [ ] Клик по категории на `/category` ведёт на `/category/{id}/cards` и вызывает `GET /api/cards/{id}`.
- [ ] Сетка рендерит по карточке на каждый ключ ответа; title в `font-bold`, definition ниже.
- [ ] Классы сетки: 1 колонка по умолчанию, 2 на `md`, 3 на `lg` (e2e: при ширине 1280 px три карточки в одном ряду).
- [ ] Add Card disabled при loading/error; Add в модалке disabled, пока Title или Definition пусты; Notes необязательно.
- [ ] Add вызывает `POST /api/cards/{categoryId}` с `{ title, definition, notes }`, карточка появляется в сетке с id из ответа.
- [ ] Редактирование: диалог предзаполнен значениями карточки, Save вызывает `PUT /api/cards/{categoryId}/{cardId}`, карточка обновляется без перезагрузки.
- [ ] Удаление: Cancel запроса не шлёт; Delete -> `DELETE`, карточка исчезает, snackbar успеха; при ошибке — «Failed to delete card», карточка остаётся.
- [ ] Иконка edit расположена левее иконки delete в правом верхнем углу карточки.
- [ ] «Show Notes» раскрывает notes, повторный клик («Hide Notes») сворачивает; у карточки с пустым `notes` кнопки нет.
- [ ] При смене `:id` в URL (без пересоздания компонента) список старой категории очищается и грузится новый; ответ старого запроса, пришедший позже, игнорируется (`latestRequestId`).
- [ ] Ответ POST/PUT/DELETE, пришедший после ухода в другую категорию, не меняет стор текущей (`ownsStore`).
- [ ] Ошибка GET -> error-состояние с Retry; Retry перезапрашивает.
- [ ] API: POST в категорию другого пользователя -> 404; PUT/DELETE чужой карточки -> 404; title пустой/из пробелов/>100, definition пустое/>500, notes >500 -> 400.
- [ ] API: удаление категории удаляет все её карточки (см. [categories.md](categories.md)).

## Статус и расхождения
Реализовано (cards-page, edit-card, delete-card).
- Хранилище — MongoDB через API вместо `backend-mock/cards.json`; форма списка `{ cardId: { title, definition, notes } }` — без обёртки `{ cards: { categoryId: ... } }`, категория в пути URL.
- **«Show Notes» не всегда**: исходная спека — кнопка внизу каждой карточки; фактически только при непустых notes.
- **Контракт портал/API**: `definition` в API обязательно (min 1; тип `CardInput.definition?` в сервисе — опциональный, но zod его требует); портал тоже требует. Ограничения длины (100/500/500) портал в форме не проверяет — превышение даст 400 и общий snackbar «Failed to ...» без деталей. Title из одних пробелов проходит `Validators.required` портала, но API (trim) вернёт 400.
- После POST портал берёт поля из ответа; после PUT — из введённых значений формы (не из ответа).
- `GET` на чужую/несуществующую категорию отдаёт `200 {}` (а не 404), поэтому страница `/category/<мусор>/cards` покажет пустое состояние; невалидный ObjectId -> 400 -> error-состояние.
- Порядок карточек — по ключам `keyvalue` (≈ порядок создания); сортировки нет.
- Подтверждение удаления и snackbar — как в исходных спеках; общий `ConfirmDialog` с кнопкой «Delete».
- Нет пагинации.

## Связанные файлы
Портал: `src/app/pages/cards/`, `components/add-card-dialog/`, `components/confirm-dialog/`, `services/cards.ts`, `services/load-status.ts`.
API: `src/routes/cards.routes.ts`, `controllers/cards.controller.ts`, `services/cards.service.ts`, `models/card.model.ts`, `middleware/validate.ts` (`createCardSchema`, `updateCardSchema`).
