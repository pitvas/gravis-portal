# Категории

## Цель
Пользователь ведёт свой список категорий (тематических наборов карточек): просматривает, добавляет, переименовывает и удаляет их; при удалении каскадно удаляются карточки.

## Пользовательский сценарий
1. Пользователь открывает `/category`; загружается список его категорий.
2. Клик по названию категории ведёт на `/category/:id/cards` (см. [cards.md](cards.md)).
3. «Add Category» -> модалка с полем Name -> Add -> категория появляется в списке, snackbar «Category added successfully».
4. Иконка `edit` у категории -> та же модалка (заголовок «Edit Category», кнопка Save, поле предзаполнено) -> snackbar «Category updated successfully».
5. Иконка `delete_outline` -> диалог подтверждения («All cards in this category will also be deleted») -> Delete -> категория исчезает, snackbar «Category deleted successfully».
6. Любая ошибка записи: snackbar «Failed to add|update|delete category». Все snackbar: действие «Close», 3 с.

## UI
- Заголовок «Categories», справа кнопка «Add Category» (disabled, пока идёт загрузка или ошибка загрузки).
- Список: по одной строке-карточке на категорию: иконка `folder_open`, название (ссылка, truncate), кнопки `edit` и `delete_outline` справа (edit левее delete). Кнопки — соседи ссылки, не её потомки.
- Состояния: loading (спиннер + «Loading categories…»), error («Couldn't load categories…» + кнопка Retry), empty («No categories yet. Click "Add Category" to create one.»), список.
- Постоянный `role="status" aria-live="polite"` регион с текстом состояния; у иконок `aria-label` «Edit category {name}» / «Delete category {name}».
- `AddCategoryDialog` (`width: 90vw`, `maxWidth: 400px`): единственное поле Name (`required`), Add/Save disabled при невалидной форме, Cancel. Один компонент на создание и правку (режим по `MAT_DIALOG_DATA = { name }`).
- `ConfirmDialog`: заголовок «Delete Category», кнопки Cancel / Delete (warn).

## Контракт API
Все ручки требуют `Authorization: Bearer`. Схема тела: `{ name: string, trim, 1–100 }`.

| Метод | Путь | Тело | Успех | Ошибки |
|---|---|---|---|---|
| GET | `/api/categories` | — | `200 { categories: { [id]: { name } } }` (пусто: `{ categories: {} }`) | `401` |
| POST | `/api/categories` | `{ name }` | `201 { id, name }` | `400` validation, `401` |
| PUT | `/api/categories/:id` | `{ name }` | `200 { id, name }` | `400` validation / `Invalid id`; `404 { error: "Category not found" }`; `401` |
| DELETE | `/api/categories/:id` | — | `200 { success: true }`; каскадно `deleteMany` карточек `{ userId, categoryId }` | `404 { error: "Category not found" }`; `400 Invalid id`; `401` |

Данные в Mongo: `Category { userId, name (<=100, trim), timestamps }`. Все запросы фильтруются по `userId`.

## Критерии приёмки
- [ ] `GET /api/categories` другого пользователя не содержит чужих категорий (изоляция по userId).
- [ ] Открытие `/category` вызывает `GET /api/categories` и рендерит по строке на каждый ключ `categories`.
- [ ] Пустой ответ показывает empty-состояние; ошибка запроса — error-состояние с Retry, повторный клик вызывает GET снова; список при ошибке очищается.
- [ ] Add Category disabled при loading и error.
- [ ] В модалке создания кнопка Add disabled при пустом Name; клик закрывает диалог со значением и вызывает `POST /api/categories { name }`.
- [ ] Успешный POST добавляет `{ [res.id]: { name: res.name } }` в стор без перезагрузки списка и показывает «Category added successfully».
- [ ] Ошибка POST показывает «Failed to add category», список не меняется.
- [ ] Edit открывает диалог с предзаполненным именем и кнопкой Save; Cancel запросов не делает; Save вызывает `PUT /api/categories/:id { name }`, имя в списке обновляется.
- [ ] Delete показывает подтверждение; Cancel не шлёт запрос; Delete шлёт `DELETE`, категория убирается из списка.
- [ ] API: `DELETE` категории удаляет и её карточки; карточки других категорий и других пользователей не затронуты.
- [ ] API: `PUT`/`DELETE` чужой или несуществующей категории -> 404.
- [ ] API: `name` пустое, из пробелов или >100 символов -> 400.
- [ ] Клик по названию ведёт на `/category/{id}/cards`.
- [ ] Запись не отменяется уходом со страницы (подписка на POST/PUT/DELETE не привязана к жизни компонента).

## Статус и расхождения
Реализовано полностью (add/edit/delete из исходных спек). Расхождения с исходными спеками:
- Хранилище — MongoDB через API, а не `backend-mock/categories.json`; id генерирует Mongo (ObjectId), форма списка `{ categories: { id: { name } } }` сохранена как в исходной спеке.
- Delete-кнопка в исходной спеке «на каждой карточке категории» — реализовано строкой списка; edit стоит слева от delete, как требовалось.
- Дубли имён не запрещены (нет unique-индекса).
- Мелкое расхождение портал/API: портал валидирует только `required` (имя из пробелов пройдёт), API делает `trim` и вернёт 400 -> snackbar «Failed to add category». Максимум 100 символов в портале не проверяется.
- После PUT портал кладёт в стор имя, введённое в диалоге, а не `res.name` (API ещё делает trim) — возможна рассинхронизация пробелов до перезагрузки.
- Порядок в списке — по ключам `keyvalue` (сортировка по id, т.е. примерно по времени создания), сортировки по имени нет.

## Связанные файлы
Портал: `src/app/pages/category/`, `components/add-category-dialog/`, `components/confirm-dialog/`, `services/category.ts`, `services/load-status.ts`.
API: `src/routes/categories.routes.ts`, `controllers/categories.controller.ts`, `services/categories.service.ts`, `models/category.model.ts`, `middleware/validate.ts` (`createCategoryValidator`, `updateCategorySchema`).
