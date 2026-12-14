# Режим игры (Play)

## Цель
Изучение карточек категории в игровой форме: листание с переворотом и тренировка с вводом ответа.

## Пользовательский сценарий
1. На странице `/category/:id/cards` кнопка Play доступна, когда в категории >= 10 карточек.
2. Клик открывает `mat-menu`: Mode First, Mode Second, Mode Third.
3. **Mode First** (флип): открывается модалка «Play Mode» со случайно перемешанным массивом карточек. На лицевой стороне `title`; клик по карточке переворачивает её (CSS 3D, 0.6 с) и показывает `definition`. Кнопки Back / Next листают карточки, счётчик «N / total». Back disabled на первой, Next — на последней.
4. **Mode Second** (флип наоборот): то же, но спереди `definition`, сзади `title`.
5. **Mode Third** (квиз): показывается `definition`, пользователь вводит `title` и жмёт Check. Правильно (без учёта регистра и крайних пробелов) — title зелёным с конфетти; неправильно — title красным. Далее Next, на последней — Finish: экран результатов (Correct / Wrong / Total и список ответов), кнопка Retry перемешивает и начинает заново.
6. Close закрывает модалку.

## UI
- Кнопка Play (зелёная) с `play_arrow`, `[matMenuTriggerFor]`, `disabled` при `cards < 10` (`MIN_CARDS_TO_PLAY = 10` в `pages/cards/cards.ts`). Подсказки, почему disabled, нет.
- `PlayDialog` (`90vw`, max `500px`), данные: `{ cards: Card[], reversed: boolean, quiz: boolean }`. Режимы: First = `{reversed:false, quiz:false}`, Second = `{reversed:true, quiz:false}`, Third = `{reversed:false, quiz:true}`.
- Карточка: `aspect-ratio: 3 / 1`, flip через `rotateY(180deg)`, `backface-visibility: hidden`; при переходе к другой карточке переворот сбрасывается мгновенно (`skipTransition`), чтобы не было видно вращения старой стороны.
- Порядок: Fisher–Yates shuffle при каждом открытии и при Retry.
- Всё изменяемое состояние — signals (`currentIndex`, `isFlipped`, `userInput`, `checked`, …).
- В квизе поле «Enter title» блокируется после проверки; Check disabled при пустом (после trim) вводе.

## Контракт API
Отдельных ручек нет. Используется уже загруженный стор `CardsService.cards()` (источник — `GET /api/cards/:categoryId`, см. [cards.md](cards.md)); результаты игры не сохраняются.

## Критерии приёмки
- [ ] При 9 карточках кнопка Play disabled; при 10 — enabled.
- [ ] Клик по Play при >= 10 карточках открывает меню с тремя пунктами: Mode First, Mode Second, Mode Third.
- [ ] Mode First: диалог открывается, в нём ровно N карточек (N = число карточек категории), на лицевой стороне `title` первой карточки.
- [ ] Порядок карточек различается между открытиями (при фиксированном `Math.random` — детерминирован, проверяем что это перестановка исходного набора без потерь и дублей).
- [ ] Клик по карточке переключает класс `flipped` и показывает `definition`; повторный клик возвращает `title`.
- [ ] Next переходит к следующей карточке и сбрасывает переворот; Back — к предыдущей; Back disabled на первой, Next disabled на последней; счётчик отражает «i / N».
- [ ] Mode Second: на лицевой стороне `definition`, на обратной `title`.
- [ ] Mode Third: Check disabled при пустом вводе; ввод `"  TITLE "` для карточки `title: "title"` засчитывается верным; неверный — увеличивает Wrong и показывает `title` красным.
- [ ] Mode Third: после последней карточки Finish показывает результаты, где Correct + Wrong = Total = N; Retry обнуляет счётчики и возвращает к первой карточке.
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
