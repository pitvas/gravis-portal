// @ts-check
const eslint = require('@eslint/js');
const { defineConfig } = require('eslint/config');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');

// Правила RxJS из скилла portal-rxjs (.claude/skills/portal-rxjs). Одна цепочка действий — один
// pipe и один subscribe в конце; здесь ловится то, что легко проверить по синтаксису.
// Список собран из констант, чтобы дополнять его одним элементом: no-restricted-syntax из
// нескольких блоков flat config НЕ складывается (позднее значение заменяет раннее), поэтому
// общие селекторы живут в RXJS_RESTRICTED_SYNTAX, а каждый блок ниже подключает их целиком
// плюс свои.
const SUBSCRIBE_CALL = "CallExpression[callee.property.name='subscribe']";
// Колбэки, переданные в subscribe: функцией или полями объекта { next, error, complete }.
const SUBSCRIBE_CALLBACKS = [
  `${SUBSCRIBE_CALL} > :function`,
  `${SUBSCRIBE_CALL} > ObjectExpression > Property > :function`,
];
const SEE_SKILL = 'См. скилл portal-rxjs.';

// Селектор «внутри колбэка subscribe»: на каждый вид колбэка своя копия селектора.
const inSubscribeCallback = (inner, message) =>
  SUBSCRIBE_CALLBACKS.map((callback) => ({ selector: `${callback} ${inner}`, message }));

const RXJS_RESTRICTED_SYNTAX = [
  ...inSubscribeCallback(
    SUBSCRIBE_CALL,
    `subscribe внутри subscribe. Сделайте внутренний вызов Observable-ом в concatMap / switchMap / exhaustMap, подписка остаётся одна, в конце цепочки. ${SEE_SKILL}`,
  ),
  {
    selector: `NewExpression[callee.name='Promise'] ${SUBSCRIBE_CALL}`,
    message: `subscribe внутри new Promise. Верните Observable и завершите его (complete) вместо Promise вокруг подписки. ${SEE_SKILL}`,
  },
  ...inSubscribeCallback(
    'CallExpression[callee.property.name=/^(then|catch|finally)$/]',
    `Promise-метод (then / catch / finally) в колбэке subscribe. Обработку ошибок и завершения держите в pipe: catchError, finalize, tap. ${SEE_SKILL}`,
  ),
  ...inSubscribeCallback(
    ':matches(CallExpression[callee.name=/^(setTimeout|setInterval)$/], CallExpression[callee.property.name=/^(setTimeout|setInterval)$/])',
    `setTimeout / setInterval в колбэке subscribe. Пауза живёт в pipe: timer, debounceTime, delay, timeout. ${SEE_SKILL}`,
  ),
  ...inSubscribeCallback(
    "CallExpression[callee.property.name='afterClosed']",
    `Ожидание результата диалога (afterClosed) в колбэке subscribe. Поставьте afterClosed() в начало pipe и продолжайте через concatMap / switchMap. ${SEE_SKILL}`,
  ),
  {
    selector: 'AwaitExpression',
    message: `await поверх Observable. Останьтесь в RxJS: цепочка операторов и один subscribe. Promise допустим только там, где его требует API (Web Locks). ${SEE_SKILL}`,
  },
  {
    selector:
      "ImportDeclaration[source.value='rxjs'] > ImportSpecifier[imported.name=/^(firstValueFrom|lastValueFrom)$/]",
    message: `firstValueFrom / lastValueFrom превращают Observable в Promise. Оставьте Observable; исключения (Web Locks в auth.ts и auth-lock.ts) помечены eslint-disable с причиной. ${SEE_SKILL}`,
  },
];

// Сервисы только отдают Observable, подписывается вызывающий (компонент владеет триггерами).
const SERVICE_SUBSCRIBE_RULE = {
  selector: SUBSCRIBE_CALL,
  message: `subscribe в сервисе. Сервис возвращает холодный Observable и пишет свои signals в tap / catchError, а подписывается компонент. Единственное исключение, route-focus.ts (общий слушатель роутера, компонента нет), помечено eslint-disable с причиной. ${SEE_SKILL}`,
};

// Подписка вне сервисов закрывается вместе с компонентом. Смотрим только цепочку, на которой
// вызван subscribe (поле callee): takeUntilDestroyed в колбэке не считается.
const COMPONENT_SUBSCRIBE_RULE = {
  selector: `${SUBSCRIBE_CALL} > MemberExpression.callee:not(:has(CallExpression[callee.name='takeUntilDestroyed']))`,
  message: `subscribe без takeUntilDestroyed(...) в цепочке. Чтение: последним оператором; запись: перед switchMap / concatMap / exhaustMap, чтобы уход со страницы не обрывал запрос. ${SEE_SKILL}`,
};

module.exports = defineConfig([
  {
    files: ['**/*.ts'],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.recommended,
      tseslint.configs.stylistic,
      angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'app',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'app',
          style: 'kebab-case',
        },
      ],
    },
  },
  {
    // Тесты и тестовые хелперы вправе ждать Promise и подписываться как угодно.
    files: ['src/**/*.ts'],
    ignores: ['**/*.spec.ts', 'src/app/testing/**', 'src/app/services/**'],
    rules: {
      'no-restricted-syntax': ['error', ...RXJS_RESTRICTED_SYNTAX, COMPONENT_SUBSCRIBE_RULE],
    },
  },
  {
    files: ['src/app/services/**/*.ts'],
    ignores: ['**/*.spec.ts'],
    rules: {
      'no-restricted-syntax': ['error', ...RXJS_RESTRICTED_SYNTAX, SERVICE_SUBSCRIBE_RULE],
    },
  },
  {
    files: ['**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
    rules: {},
  },
]);
