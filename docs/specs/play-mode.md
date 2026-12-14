# Режим игры (Play)

## Цель
Изучение карточек категории в игровой форме: листание с переворотом и тренировка с вводом ответа.

## Пользовательский сценарий
1. На странице `/category/:id/cards` кнопка Play доступна, когда в категории >= 10 карточек.
2. Клик открывает `mat-menu`: Mode First, Mode Second, Mode Third.
3. **Mode First** (флип): открывается модалка «Play Mode» со случайно перемешанным массивом карточек. На лицевой стороне `title`; клик (или Enter/Space при фокусе) по карточке переворачивает её (CSS 3D, 0.6 с) и показывает `definition`. Кнопки Back / Next листают карточки, счётчик «N / total». Back disabled на первой, Next — на последней.
4. **Mode Second** (флип наоборот): то же, но спереди `definition`, сзади `title`.
5. **Mode Third** (квиз): показывается `definition`, пользователь вводит `title` и жмёт Check. Enter в поле: до проверки — Check, после — Next/Finish. Правильно (без учёта регистра и крайних пробелов) — title зелёным с конфетти; неправильно — title красным. Далее Next, на последней — Finish: экран результатов (Correct / Wrong / Total и список ответов), кнопка Retry перемешивает и начинает заново.
6. Close закрывает модалку.

## UI
- Кнопка Play (зелёная `accent-500`, **тёмный** текст и иконка `text-text-primary` — 5.79:1; белый давал 2.54:1; hover — `accent-400`, 7.64:1) с `play_arrow`, `[matMenuTriggerFor]`, при `cards < 10` — `aria-disabled="true"` (`MIN_CARDS_TO_PLAY = 10` в `pages/cards/cards.ts`). Нативный `disabled` не используем: у такой кнопки нет mouseenter/focus, и тултип не показался бы ни мышью, ни с клавиатуры; кнопка остаётся в порядке Tab. `MatMenuTrigger` при `aria-disabled="true"` меню не открывает. Вид заблокированной — `aria-disabled:opacity-50 aria-disabled:cursor-not-allowed`, hover-заливка только `not-aria-disabled:hover:bg-accent-400`. Пока кнопка заблокирована на загруженном списке, на ней `MatTooltip` «Add at least 10 cards to play» с задержкой появления и скрытия 1000 мс (`PLAY_HINT_DELAY_MS`); видимой строки нет. Вне этого состояния (загрузка, ошибка, >= 10) сообщение тултипа пустое — он не показывается и не вешает `aria-describedby`.
- `PlayDialog` (`90vw`, max `500px`), данные: `{ cards: Card[], reversed: boolean, quiz: boolean }`. Режимы: First = `{reversed:false, quiz:false}`, Second = `{reversed:true, quiz:false}`, Third = `{reversed:false, quiz:true}`.
- Флип-карточка — нативная `<button type="button">` (внутри только `span`): клавиатура работает, есть `:focus-visible`, подсказка «Click the card to flip» связана через `aria-describedby`; скрытая сторона `aria-hidden`, новый видимый текст объявляется live-областью (`role="status"`, одна на диалог).
- Карточка (флип и квиз): `aspect-ratio: 3 / 1` — минимум, а не жёсткий размер: обе стороны лежат в одной grid-ячейке и карточка растёт по самому длинному содержимому (`overflow-wrap: anywhere`), flip через `rotateY(180deg)`, `backface-visibility: hidden`; при переходе к другой карточке переворот сбрасывается мгновенно (`skipTransition`), чтобы не было видно вращения старой стороны.
- Порядок: Fisher–Yates shuffle при каждом открытии и при Retry.
- Всё изменяемое состояние — signals (`currentIndex`, `isFlipped`, `userInput`, `checked`, …).
- В квизе поле «Enter title» после проверки `readonly` (не `disabled`, чтобы не терять фокус); фокус возвращается в поле после Check/Next/Retry, после Finish — на заголовок результатов. Результат проверки объявляется текстом: «Correct» / «Wrong. Correct answer: <title>». Статусный текст и иконки (счётчики, title после проверки, список результатов) используют `success-700`/`error-700` (AA).
- Экран результатов: список ответов — `<ul>/<li>`, в каждом пункте sr-only статус.
- Квиз: definition остаётся в той же grid-ячейке (невидимым, `aria-hidden`) после проверки, результат кладётся поверх — высота карточки не прыгает. Поле связано с definition через `aria-describedby`.
- Кнопки Back/Next во флип-режиме — `disabledInteractive`: на границах остаются фокусируемыми (`aria-disabled`, без `disabled`).
- Смена карточки (Next/Back, Retry) объявляется live-областью: «N / total: текст лицевой стороны» (в квизе — definition).
- Фокус-кольцо флип-карточки рисуется на её сторонах (`.card-front`/`.card-back`, `outline-offset: -2px`, внутрь): outline самой кнопки перекрывается сторонами в 3D-контексте, а снаружи его срезает скроллер диалога. Список ответов обёрнут в `role="region"` `aria-label="Answers"` `tabindex="0"`.
- Диалог открывается с `restoreFocus` = кнопка Play (пункт меню к закрытию уже уничтожен).
- `prefers-reduced-motion: reduce`: переворот без анимации, без pop-in, без конфетти.
- В квизе Check disabled при пустом (после trim) вводе.

## Контракт API
Отдельных ручек нет. Используется уже загруженный стор `CardsService.cards()` (источник — `GET /api/cards/:categoryId`, см. [cards.md](cards.md)); результаты игры не сохраняются.

## Критерии приёмки
- [ ] При 9 карточках у Play `aria-disabled="true"` (без нативного `disabled`), тултип «Add at least 10 cards to play» с задержками 1000/1000 мс, видимой подсказки нет; клик, Enter и Space меню не открывают. При 10 — `aria-disabled` нет, сообщение тултипа пустое, клик открывает меню. Во время загрузки и при ошибке сообщение тултипа пустое.
- [ ] Play: тёмный текст на `accent-500` (контраст ≥ 4.5:1), hover `accent-400`.
- [ ] Клик по Play при >= 10 карточках открывает меню с тремя пунктами: Mode First, Mode Second, Mode Third.
- [ ] Mode First: диалог открывается, в нём ровно N карточек (N = число карточек категории), на лицевой стороне `title` первой карточки.
- [ ] Порядок карточек различается между открытиями (при фиксированном `Math.random` — детерминирован, проверяем что это перестановка исходного набора без потерь и дублей).
- [ ] Клик по карточке (нативная `button`) переключает класс `flipped` и показывает `definition`; повторный клик возвращает `title`; скрытая сторона `aria-hidden`.
- [ ] Next переходит к следующей карточке и сбрасывает переворот; Back — к предыдущей; Back disabled на первой, Next disabled на последней; счётчик отражает «i / N».
- [ ] Mode Second: на лицевой стороне `definition`, на обратной `title`.
- [ ] Mode Third: Check disabled при пустом вводе; ввод `"  TITLE "` для карточки `title: "title"` засчитывается верным; неверный — увеличивает Wrong и показывает `title` красным.
- [ ] Mode Third: после последней карточки Finish показывает результаты, где Correct + Wrong = Total = N; Retry обнуляет счётчики и возвращает к первой карточке.
- [ ] Mode Third: Enter в поле — Check, затем Next, на последней — Finish; после Check поле `readonly` и сохраняет фокус; live-область говорит «Correct» или «Wrong. Correct answer: …».
- [ ] Результаты — `<ul>/<li>` с sr-only статусом; после Finish фокус на заголовке результатов.
- [ ] При ширине 320 px длинный `definition` не обрезается (карточка растёт, 3:1 — минимум); при reduced motion нет анимаций и конфетти.
- [ ] На последней карточке Next (на первой Back) без `disabled`, с `aria-disabled="true"`, остаётся в фокусе; клик индекс не меняет.
- [ ] Смена карточки объявляется «N / total: …»; после Check высота карточки квиза не меняется.
- [ ] Диалог открывается с `restoreFocus` на кнопку Play.
- [ ] Close закрывает диалог.

## Статус и расхождения
Реализовано и **шире исходной спеки**.
- Исходная спека описывала два пункта меню: Mode First и Mode Second, и реализацию только Mode First. Фактически в меню **три** режима, **Mode Second реализован** (флип с `definition` спереди), добавлен **Mode Third** (квиз с вводом и конфетти).
- Исходная спека: «массив из cards.json по id категории» — теперь берётся из стора, загруженного из API; повторного запроса при открытии нет.
- Мелочи: нет проверки `cards.length >= 10` внутри диалога (защита только disabled-кнопкой); пустой массив не падает (`currentCard` может быть `undefined`). Результаты квиза нигде не сохраняются. Пункты меню называются нейтрально (Mode First/Second/Third), без описания режима.
- Размер порога (10) — константа в коде; при изменении порога править спеку и тест.

## Связанные файлы
Портал: `src/app/components/play-dialog/` (`.ts`, `.html`, `.scss`), `pages/cards/cards.{ts,html}`, `services/cards.ts`.
API: — (только `GET /api/cards/:categoryId`, `src/services/cards.service.ts`).
