# Категории

## Цель
Пользователь ведёт свой список категорий (тематических наборов карточек): просматривает, добавляет, переименовывает и удаляет их; при удалении каскадно удаляются карточки.

## Пользовательский сценарий
1. Пользователь открывает `/category`; загружается список его категорий.
2. Клик по названию категории ведёт на `/category/:id/cards` (см. [cards.md](cards.md)).
3. «Add Category» -> модалка с полем Name -> Add -> пока идёт запрос, модалка закрыта оверлеем со спиннером; после успеха закрывается, категория появляется в списке, snackbar «Category added successfully». При ошибке модалка остаётся открытой с введённым именем и сообщением «Failed to add category. Please try again.».
4. Иконка `edit` у категории -> та же модалка (заголовок «Edit Category», кнопка Save, поле предзаполнено) -> то же поведение сохранения, snackbar «Category updated successfully»; при ошибке — «Failed to update category. Please try again.» в модалке.
5. Иконка `delete_outline` -> диалог подтверждения («All cards in this category will also be deleted») -> Delete -> категория исчезает, snackbar «Category deleted successfully».
6. Ошибка добавления/переименования показывается в самой модалке (inline, см. UI), snackbar нет. Ошибка удаления: snackbar «Failed to delete category» (через `NotifyService.error`: не закрывается сам, `assertive`, действие «Close»). Успешные snackbar — `NotifyService.success`: действие «Close», 5 с.

## Стартовый набор
Новый пользователь сразу видит две категории, `Travel` и `Celebrations`, по 15 карточек в каждой: `title` — английское слово, `definition` — французский перевод, `notes` — пример предложения. Карточек больше 10, поэтому Play доступен сразу (см. [play-mode.md](play-mode.md)).

- Набор создаёт API при `register`, до ответа. Портал о нём не знает: это обычные категории и карточки, их можно править и удалять. Удалённые не возвращаются.
- Те, кто зарегистрировался до появления набора, его не получают.
- Если записать набор не удалось, регистрация всё равно успешна, и пользователь видит пустой список.
- Слова и правила их подбора — `gravis-api/src/content/starter-content.ts`.

## UI
- Заголовок «Categories», справа кнопка «Add Category» (disabled, пока идёт загрузка или ошибка загрузки).
- Список: `<ul role="list">`, по `<li>` на категорию: иконка `folder_open`, название (ссылка), кнопки `edit` и `delete_outline` справа (edit левее delete). Кнопки — соседи ссылки, не её потомки. Зона нажатия — вся строка (stretched link: `li` `relative`, `a::after` `absolute inset-0`, кнопки `relative z-10`). Длинное название переносится (`break-words`, `overflow-wrap: anywhere`, `min-w-0`), не обрезается; на 320 px нет горизонтального скролла.
- Состояния: loading (спиннер + «Loading categories…»), error («Couldn't load categories…» + кнопка Retry, `type="button"`), empty («No categories yet. Click "Add Category" to create one.»), список. Всё это лежит в контейнере `tabindex="-1"` (без outline), который переживает смену состояний.
- Постоянный `role="status" aria-live="polite"` регион с текстом состояния («Loading categories», «1 category loaded» / «N categories loaded», «No categories yet», «Could not load categories»). Текст меняется только при смене статуса загрузки, а не при add/delete (иначе дублирует snackbar). У иконок `aria-label` «Edit category {name}» / «Delete category {name}»; иконка «плюс» в Add Category — `aria-hidden`.
- **Фокус**: после успешного удаления — на ссылку следующей строки (если удалена последняя — предыдущей), если список опустел — на «Add Category»; после Retry — на контейнер результата (кнопка Retry уничтожается).
- `AddCategoryDialog` (`width: 90vw`, `maxWidth: 400px`): единственное поле Name внутри `<form (ngSubmit)>` (`required`, `pattern(/\S/)` — не только пробелы, `maxLength(100)`, как на сервере), отдельные `mat-error` на каждый случай, счётчик `mat-hint` «n/100», без `placeholder`, `autocomplete="off"`. Кнопка Add/Save — `type="submit"` (`form="category-form"`) с `disabledInteractive`: выглядит disabled при невалидной форме, но остаётся в фокусе; Enter на невалидной форме помечает поле и фокусирует его, на валидной — запускает сохранение. Cancel. Один компонент на создание и правку: `MAT_DIALOG_DATA: AddCategoryDialogData { name?: string; save: (name) => Observable }`, режим правки — по наличию `name`.
  - **Сохраняет сам диалог**: страница передаёт `save` (вызов `CategoryService` + `tap` с обновлением стора и `notify.success`), диалог подписывается и вызывает `dialogRef.close(name)` только после успешного ответа. Уничтожение диалога/страницы прекращает приём новых отправок, но уже отправленную запись не отменяет (отписка от запроса оборвала бы `xhr`); ответ после закрытия диалога его состояние не трогает.
  - **Во время запроса** (`isSaving`): поверх всей модалки оверлей `.dialog-saving-overlay` с `mat-progress-spinner` (indeterminate, 40 px, `aria-hidden` (о сохранении сообщает `role=status`)); он перехватывает клики сразу, но проявляется через 200 мс (fade-in 150 мс), чтобы быстрый ответ не мигал; при `prefers-reduced-motion` — без плавности. Подписи кнопок не меняются. Поле `readonly`, submit `disabledInteractive` + guard (повторный Enter/клик не шлёт второй запрос), Cancel `disabled`, `dialogRef.disableClose = true` (Esc и клик по фону не закрывают); фокус остаётся на месте. Постоянный sr-only `role="status"` пишет «Saving…» на время запроса.
  - **При ошибке**: диалог открыт, имя сохранено, `disableClose` снят, постоянный `<p role="alert">` (`px-6 text-error-700`) между `mat-dialog-content` и кнопками (вне прокрутки, виден всегда; пустой не занимает высоты) с «Failed to add category. Please try again.» / «Failed to update category. Please try again.». Сбрасывается при изменении поля и при новой отправке. Snackbar для add/edit нет.
- `ConfirmDialog`: заголовок «Delete Category», кнопки Cancel / Delete (красная: токены `--mat-button-filled-container-color: error-700` + белый текст, 6.47:1; `color="warn"` в Material 3 не работает). Открывается через `confirmDialogConfig()`: `role: 'alertdialog'`, `ariaDescribedBy` на абзац сообщения; длинное сообщение переносится.

## Контракт API
Все ручки требуют `Authorization: Bearer`. Схема тела: `{ name: string, trim, 1–100 }`.

| Метод | Путь | Тело | Успех | Ошибки |
|---|---|---|---|---|
| GET | `/api/categories` | — | `200 { categories: { [id]: { name } } }` (пусто: `{ categories: {} }`). С `?q=` — только подходящие, см. [search.md](search.md) | `401`; `400` validation (`q`) |
| POST | `/api/categories` | `{ name }` | `201 { id, name }` | `400` validation, `401` |
| PUT | `/api/categories/:id` | `{ name }` | `200 { id, name }` | `400` validation / `Invalid id`; `404 { error: "Category not found" }`; `401` |
| DELETE | `/api/categories/:id` | — | `200 { success: true }`; каскадно `deleteMany` карточек `{ userId, categoryId }` | `404 { error: "Category not found" }`; `400 Invalid id`; `401` |

Данные в Mongo: `Category { userId, name (<=100, trim), timestamps }`. Все запросы фильтруются по `userId`.

## Критерии приёмки
- [ ] `GET /api/categories` другого пользователя не содержит чужих категорий (изоляция по userId).
- [ ] Открытие `/category` вызывает `GET /api/categories` и рендерит по строке на каждый ключ `categories`.
- [ ] Пустой ответ показывает empty-состояние; ошибка запроса — error-состояние с Retry, повторный клик вызывает GET снова; список при ошибке очищается.
- [ ] Add Category disabled при loading и error.
- [ ] В модалке создания кнопка Add disabled при пустом Name; submit вызывает `POST /api/categories { name }`, диалог закрывается только после успешного ответа.
- [ ] Успешный POST добавляет `{ [res.id]: { name: res.name } }` в стор без перезагрузки списка и показывает «Category added successfully».
- [ ] Ошибка POST/PUT: диалог остаётся открытым, введённое имя сохранено, в `role=alert` — «Failed to add|update category. Please try again.», список не меняется, snackbar об ошибке нет; правка поля сбрасывает сообщение.
- [ ] Во время запроса: оверлей со спиннером, `disableClose === true`, Cancel disabled, поле readonly, статус «Saving…»; повторная отправка не шлёт второй запрос; после ответа/ошибки блокировки сняты.
- [ ] Список — `ul[role=list] > li`; ссылка и кнопки — соседи; длинное название переносится.
- [ ] Live-статус: «1 category loaded» / «N categories loaded»; add/delete текст региона не меняют.
- [ ] После удаления фокус на ссылке соседней строки (следующая, иначе предыдущая), при пустом списке — на «Add Category»; после Retry — на контейнере результата.
- [ ] Модалка: имя из пробелов и >100 символов невалидны (сообщения в форме, счётчик n/100); Enter на невалидной форме фокусирует поле; на валидной — запускает сохранение.
- [ ] Подтверждение удаления: `role="alertdialog"`, `aria-describedby` на сообщение, кнопка Delete красная.
- [ ] Edit открывает диалог с предзаполненным именем и кнопкой Save; Cancel запросов не делает; Save вызывает `PUT /api/categories/:id { name }`, имя в списке обновляется после успешного ответа.
- [ ] Delete показывает подтверждение; Cancel не шлёт запрос; Delete шлёт `DELETE`, категория убирается из списка.
- [ ] API: `DELETE` категории удаляет и её карточки; карточки других категорий и других пользователей не затронуты.
- [ ] API: `PUT`/`DELETE` чужой или несуществующей категории -> 404.
- [ ] API: `name` пустое, из пробелов или >100 символов -> 400.
- [ ] Клик по названию ведёт на `/category/{id}/cards`.
- [ ] Уход со страницы не отменяет уже отправленную запись (POST/PUT/DELETE): ответ обновляет список и показывает snackbar. Загрузку списка уход отменяет, новый заход грузит его заново.
- [ ] API: после `register` в `GET /api/categories` две категории, `Travel` и `Celebrations`, в каждой 15 карточек с непустыми `title`, `definition` и `notes`.
- [ ] API: удалённая стартовая категория не появляется после повторного входа; правки одного пользователя не видны другому.
- [ ] API: сбой записи набора не мешает регистрации: ответ `201`, категорий и карточек у пользователя нет.

## Статус и расхождения
Реализовано полностью (add/edit/delete из исходных спек). Расхождения с исходными спеками:
- Хранилище — MongoDB через API, а не `backend-mock/categories.json`; id генерирует Mongo (ObjectId), форма списка `{ categories: { id: { name } } }` сохранена как в исходной спеке.
- Delete-кнопка в исходной спеке «на каждой карточке категории» — реализовано строкой списка; edit стоит слева от delete, как требовалось.
- Дубли имён не запрещены (нет unique-индекса).
- Портал валидирует так же, как API: `required`, не только пробелы, максимум 100 (но имя уходит как введено, trim делает API).
- После PUT портал кладёт в стор имя, введённое в диалоге, а не `res.name` (API ещё делает trim) — возможна рассинхронизация пробелов до перезагрузки.
- Порядок в списке — по ключам `keyvalue` (сортировка по id, т.е. примерно по времени создания), сортировки по имени нет.

## Связанные файлы
Портал: `src/app/pages/category/`, `components/add-category-dialog/`, `components/confirm-dialog/`, `services/category.ts`, `services/load-status.ts`.
API: `src/routes/categories.routes.ts`, `controllers/categories.controller.ts`, `services/categories.service.ts`, `models/category.model.ts`, `middleware/validate.ts` (`createCategoryValidator`, `updateCategorySchema`).
