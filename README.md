# Gravis

A web app for learning words with flashcards. You sort cards into categories and practise them in three game modes.

**Live:** <https://gravis-portal.pages.dev>

![Cards in a category](docs/images/cards.png)

## What it does

- **Categories and cards.** Create, edit and delete them. A card has a title, a definition and optional notes.
- **Play.** Three modes, from 10 cards: flip from title to definition, flip from definition to title, or type the title yourself. The quiz ends with a score and a list of your answers.
- **Account.** Sign up with an email code, sign in, reset a forgotten password, change the password.

The search box and the bell in the header are placeholders for now.

![Quiz mode](docs/images/quiz.png)

## Stack

- Angular 22: standalone components, signals, lazy routes
- Angular Material and Tailwind CSS 4
- TypeScript, RxJS
- Vitest, ESLint, Prettier, Husky
- Cloudflare Pages with a Pages Function as the API proxy

The backend (Express 5, MongoDB) lives in a separate private repository.

## How it works

```mermaid
flowchart LR
  B[Browser] -->|pages and /api/*| P[Cloudflare Pages]
  P -->|static files| B
  P -->|/api/*| F[Pages Function]
  F --> A[Express API]
  A --> D[(MongoDB)]
```

The browser only talks to one origin. A Pages Function forwards `/api/*` to the API, so there is no CORS and the session cookie is first-party.

A few decisions worth a look:

- **Session.** The access token lives in memory only, and the refresh token is in an `HttpOnly` cookie. Refresh tokens are single-use, so requests that replace the cookie take a lock shared by all tabs (Web Locks). Without it, two tabs refreshing at the same moment could end the session. See [`auth-lock.ts`](src/app/services/auth-lock.ts) and [`auth.interceptor.ts`](src/app/services/auth.interceptor.ts).
- **One flow, two uses.** Registration and password reset share the email and code steps; route data picks the variant. See [`app.routes.ts`](src/app/app.routes.ts).
- **Bundle size.** The build fails if the initial bundle goes over 1 MB and warns at 500 kB. It is about 340 kB now (90 kB compressed), because pages, layouts and dialogs load on demand.
- **Accessibility.** Keyboard use, focus after navigation and dialogs, live regions, contrast, reduced motion and 320 px screens are part of the acceptance criteria.
- **Security.** A Content Security Policy that allows no inline scripts, in [`public/_headers`](public/_headers). The sign-in flow follows OWASP ASVS 5.0 level 1 (self-assessed).

## Run it locally

You need Node 24 (see [`.node-version`](.node-version)).

```bash
npm ci
npm start        # http://localhost:4200
```

The dev server forwards `/api` to `http://localhost:3000`. Without the API you get the sign-in pages, but you cannot sign in. The checks below need no backend:

```bash
npm test         # unit tests for the app and the proxy function
npm run check    # lint, types, tests and a production build
```

## Project structure

```
functions/api/        Cloudflare Pages Function, the /api proxy
public/               security headers, redirects
src/app/pages/        one folder per page
src/app/components/   layouts, dialogs, shared controls
src/app/services/     HTTP, session and list state (signals)
tests/functions/      tests for the proxy function
docs/specs/           feature specs with acceptance criteria
docs/design-system.md colours, type and component patterns
```

Unit tests sit next to the code they cover.

## Documentation

Every feature starts with a spec, and its acceptance criteria are the basis for the tests. The [specs](docs/specs/README.md) and the [design system](docs/design-system.md) are written in Russian.
