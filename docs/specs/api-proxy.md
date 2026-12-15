# Same-origin прокси и заголовки безопасности

## Цель
Портал и API доступны браузеру с одного origin: `/api/*` на домене портала проксируется в `gravis-api`. Refresh-cookie становится first-party, поэтому работает `SameSite=Lax`, а Safari не теряет сессию при перезагрузке. Заголовки безопасности портала уменьшают ущерб от возможной XSS: access-токен живёт в памяти страницы, и CSP — его главная защита.

## Пользовательский сценарий
Для пользователя ничего не меняется, кроме одного: после перезагрузки в Safari/iOS он остаётся в аккаунте. До прокси портал (`gravis-portal.pages.dev`) и API (`gravis-api.duckdns.org`) были для браузера разными сайтами, и Safari блокировал cookie API как стороннюю.

## Устройство

| Среда | Кто проксирует `/api/*` | Куда |
|---|---|---|
| dev | dev-server Angular, `proxy.conf.json` | `http://localhost:3000` |
| prod | Cloudflare Pages Function `functions/api/[[path]].ts` | env `API_ORIGIN` |

- `environment.apiBaseUrl` = `''` в обеих средах: запросы относительные. `withCredentials` и CORS не нужны.
- `public/_routes.json` включает Function только для `/api/*`: статика и SPA-фолбэк не тратят суточную квоту Functions (100 тыс. запросов на бесплатном тарифе).

**Function** прозрачно передаёт метод, путь, query, тело и заголовки, возвращает статус, тело и `Set-Cookie`, редиректы не раскрывает (`redirect: 'manual'`). Дополнительно:
1. Удаляет из входящего запроса `X-Proxy-Secret`, `X-Client-IP` и `X-Forwarded-For`, чтобы клиент не мог их подделать.
2. Ставит `X-Proxy-Secret` (env `PROXY_SECRET`) и `X-Client-IP` (из `CF-Connecting-IP`). Без этого API видел бы адреса Cloudflare, и лимиты по IP были бы общими для всех пользователей.
3. Нет `API_ORIGIN` или `PROXY_SECRET` — `503 { "error": "API proxy is not configured" }`. Секрет заводится только для окружения Production, поэтому preview-сборки веток не работают с продовыми данными.
4. API недоступен — `502 { "error": "API is unavailable" }`. Это и исключение `fetch`, и ответ со статусом от 502 без JSON: так выглядят 52x от Cloudflare и пустой `502` от Caddy. JSON-ошибки самого API проходят как есть.

**API в production** отклоняет запросы без верного `X-Proxy-Secret` (`403 { "error": "Forbidden" }`, сравнение постоянного времени), кроме `GET /health`; IP клиента берёт из `X-Client-IP`. Прямое обращение к `gravis-api.duckdns.org` закрыто.

## Заголовки портала (`public/_headers`)

| Заголовок | Значение |
|---|---|
| `Content-Security-Policy` | `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` |
| `Strict-Transport-Security` | `max-age=31536000` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |

- `'unsafe-inline'` только для стилей: Angular вставляет стили компонентов во время работы, а nonce на статическом хостинге не выдать.
- **Ловушка:** встраивание critical CSS добавляет в `index.html` встроенный скрипт, который включает основные стили; `script-src 'self'` его заблокирует, и страница останется без них. Решение — `optimization.styles.inlineCritical: false` в `angular.json`. Бюджет initial-чанка при этом не повышать.
- `_headers` и `_redirects` не действуют на ответы Pages Functions ([документация](https://developers.cloudflare.com/pages/configuration/headers/)), поэтому заголовки ответов `/api/*` ставит сам API (helmet, `Cache-Control: no-store`).

## Критерии приёмки
- [ ] В собранном портале нет обращений к `gravis-api.duckdns.org` и `localhost:3000`; все запросы идут на относительный `/api/...`.
- [ ] dev: вход, перезагрузка страницы и выход работают через `http://localhost:4200` с `proxy.conf.json`.
- [ ] Function: метод, query, тело и `Set-Cookie` проходят без изменений; статус ошибки API доходит до клиента.
- [ ] Function: присланные клиентом `X-Proxy-Secret`, `X-Client-IP`, `X-Forwarded-For` до API не доходят; `X-Client-IP` равен `CF-Connecting-IP`.
- [ ] Function: без env — `503`, при недоступном API — `502`, оба в формате `{ error }`.
- [ ] `_routes.json`: `include` = `["/api/*"]`.
- [ ] Prod-сборка, отданная с заголовками из `_headers`, работает без нарушений CSP в консоли: логин, категории, карточки, диалоги, режим игры; стили и иконки на месте.
- [ ] API в production: без секрета — `403`, `/health` — `200`; лимиты считаются по `X-Client-IP`.

## Статус и расхождения
Реализовано: портал — PR P1, API — A1. В проде с 2026-12-15. Откатывать портал и API только вместе, порядок — `gravis-api/DEPLOY.md`.
- Секреты в Cloudflare и в `.env` сервера заводит человек.
- PR #6 («Add Cloudflare Workers configuration», бот Cloudflare) переводит проект с Pages на Workers, где папка `functions/` не работает. Закрыт без слияния; такие PR не вливать.

## Связанные файлы
Портал: `functions/api/[[path]].ts`, `public/{_routes.json,_headers}`, `proxy.conf.json`, `angular.json`, `src/environments/*`.
API: `src/app.ts`, `config/env.ts`, `middleware/{proxy,rate-limit}.ts`.
