# Gravis

[![CI](https://github.com/pitvas/gravis-portal/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/pitvas/gravis-portal/actions/workflows/ci.yml)

A web app for learning words with flashcards. You keep cards in categories, practise them in three game modes, and can ask a built-in AI assistant to prepare new cards for you.

**[Open the app](https://gravis-portal.pages.dev)** · [Feature specs](docs/specs/README.md) · [Design system](docs/design-system.md) · [AI agent harness](#the-ai-agent-harness)

No sign-up needed: press **Try the demo** on the sign-in page. You get your own temporary account with two ready-made categories.

![The assistant drafts ten Spanish cards, the user checks them, presses Create and opens the new category](docs/images/assistant.gif)

## What it does

### AI assistant

The chat explains how the app works and drafts categories and cards. It can read your cards, but it cannot save, edit or delete anything. A draft shows every card first, you remove the ones you don't want, and only the **Create** button writes to the database. Replies stream in and can be stopped.

### Play

Three modes, from 10 cards: flip from title to definition, flip from definition to title, or type the title yourself. The typing mode ends with a score and a list of your answers.

![Typing answers in Play: a correct one, a wrong one without the article, and the results](docs/images/play.gif)

### Search, sorting and pages

Search runs as you type. The order is remembered separately for categories and cards, and the page number is in the address, so the Back button works.

![Searching cards, sorting them A to Z and opening the second page](docs/images/lists.gif)

### Phone

The layout works down to 320 px. On a narrow screen the assistant takes the full width instead of pushing the page aside.

![Cards, Play and the assistant on a phone screen](docs/images/phones.png)

### Account

Sign-up with an email code, sign-in, password reset, and a password change that signs out all other devices.

<sub>Recorded locally with demo data. The assistant's replies in the recordings are scripted; the live app uses Claude Haiku 5.5.</sub>

## Architecture

```mermaid
flowchart TB
  B["Browser<br/>Angular app"] -->|"pages and /api/*"| P[Cloudflare Pages]
  P -->|"/api/*"| F["Pages Function<br/>proxy"]
  F --> A[Express API]
  A --> D[(MongoDB)]
  A -->|assistant| C[Claude API]
```

| Part     | Built with                                                                            |
| -------- | ------------------------------------------------------------------------------------- |
| Frontend | Angular 22 (standalone, signals, lazy routes), RxJS, Angular Material, Tailwind CSS 4 |
| Edge     | Cloudflare Pages and a Pages Function that proxies `/api/*`                           |
| Backend  | Express 5, MongoDB, Claude API. It lives in a separate private repository             |
| Tooling  | TypeScript, Vitest, ESLint, Prettier, Husky, GitHub Actions                           |

## Decisions worth a look

**Two tabs must not break the session.** Refresh tokens are single-use, so two tabs refreshing at the same moment look like a stolen token and end the session. Requests that replace the cookie take a lock shared by all tabs (Web Locks), and parallel requests inside one tab share a single refresh. The access token stays in memory only. See [`auth.ts`](src/app/services/auth.ts) and [`auth-lock.ts`](src/app/services/auth-lock.ts).

**The model proposes, the user decides.** The system prompt and the tool list live on the server. The tools run in the browser with the user's own session: two of them read, and the third only shows a draft. Replies are rendered as plain text, so nothing the model writes can become markup. The user's name, email and the notes on saved cards are never sent to the model. See [`assistant-adapter.ts`](src/app/components/assistant-chat/assistant-adapter.ts) and [`assistant-store.ts`](src/app/components/assistant-chat/assistant-store.ts).

**One action, one request.** Category, page, order and search query form a single `computed` target, and one `switchMap` loads it. Typing, sorting and paging cannot race each other, and the two list pages share the same controller and the same test suite. See [`list-page-controller.ts`](src/app/pages/list-page-controller.ts).

**One origin.** The browser never talks to the API host. A Pages Function forwards `/api/*`, so there is no CORS and the session cookie is first-party. The price is one more network hop. See the [proxy function](functions/api/%5B%5Bpath%5D%5D.ts).

**The first load stays small.** The initial bundle is about 344 kB (90 kB over the network). Pages, layouts and dialogs load on demand, and the assistant's 154 kB arrive only when the panel is first opened. The build fails if the initial bundle passes 1 MB.

## Quality

- **Tests.** About 1,300 unit tests for the app and 69 for the proxy. The assistant is tested against a fake streaming server, so the tests never call the model. The prompt is checked separately: 15 scripted conversations with the real model. The full check runs on every pull request.
- **Accessibility.** The acceptance criteria cover keyboard use, focus after navigation and dialogs, live regions, contrast, reduced motion and 320 px screens.
- **Security.** A Content Security Policy without inline scripts ([`_headers`](public/_headers)). The sign-in flow follows OWASP ASVS 5.0 level 1 (self-assessed).

## The AI agent harness

I build Gravis with AI coding agents (Claude Code). An agent writes code quickly, but it also forgets conventions, skips checks and reports success too early. So I built a harness around it, and it lives in this repository: the agents get their context from files, each has a narrow role, and the rules that matter most are also enforced by tools, so they do not depend on the prompt.

```mermaid
flowchart TB
  H["Me<br/>goals, decisions, approval"] --> S["Spec<br/>acceptance criteria"]
  S --> AG
  subgraph AG[Subagents]
    direction LR
    D["ui-designer<br/>layout, states, texts"] --> C["portal-developer<br/>code and tests"]
    C --> R["ui-reviewer<br/>UX and accessibility"]
    R -->|findings| C
  end
  AG --> G["Hooks and CI<br/>lint, types, tests, build"]
  G --> P[Pull request]
```

A coordinator session runs this loop: it hands out tasks, checks the results itself and is the only one that commits. The designer and the reviewer join when the interface changes.

**Three agents with narrow roles.** They are defined in [`.claude/agents`](.claude/agents). The reviewer is limited by its list of tools, the other two by their instructions.

| Agent              | Does                                                                       | Does not                                  |
| ------------------ | -------------------------------------------------------------------------- | ----------------------------------------- |
| `ui-designer`      | Writes the UI part of the spec before any code and keeps the design system | Touch `src/`                              |
| `portal-developer` | Writes code and tests, starting from a failing test                        | Commit, push, add dependencies on its own |
| `ui-reviewer`      | Checks the result against the spec and WCAG 2.2, also in a browser         | Edit files                                |

**Rules that enforce themselves.** A rule that exists only as text gets broken sooner or later, so the important ones have a second layer:

| Rule                                                         | What enforces it                                                                                                                                                                                                             |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Async code follows one RxJS pattern                          | My own skill [`portal-rxjs`](.claude/skills/portal-rxjs/SKILL.md), plus [ESLint rules](eslint.config.js) whose messages name the fix and the skill                                                                           |
| No direct push to `dev` or `main`, only `dev` goes to `main` | A [hook](.claude/hooks/guard-bash.sh) that checks every shell command of an agent before it runs. It also blocks force-push and `reset --hard`. GitHub branch protection requires a pull request with green CI from everyone |
| Secrets stay unread                                          | Denied in [`settings.json`](.claude/settings.json), and again in the hook                                                                                                                                                    |
| "Done" means checked                                         | Git hooks lint each commit and run the tests and a build before a push. [CI](.github/workflows/ci.yml) repeats the full check on a clean machine                                                                             |
| The bundle stays small                                       | A size budget that fails the build                                                                                                                                                                                           |
| Third-party skills do not change silently                    | They are copied into the repository, and [`skills-lock.json`](skills-lock.json) records where each came from                                                                                                                 |

The hook protects against an agent's mistakes. It is not a security boundary, and it says so in its first lines.

**Context lives in files.** [`CLAUDE.md`](CLAUDE.md) holds the architecture, conventions and the reasons behind them, so a new session starts with the same knowledge as the last one. Every feature starts with a [spec](docs/specs/README.md): scenario, UI states, API contract and acceptance criteria, which then become tests. The [design system](docs/design-system.md) does the same for the interface. Specs, the design system and agent instructions are written in Russian.

## Run it locally

The backend is in a private repository, so the full app does not run from this repo alone. To try it, [open the live version](https://gravis-portal.pages.dev). Locally you can run the interface up to the sign-in page and all the checks.

You need Node 24 (see [`.node-version`](.node-version)).

```bash
npm ci
npm start        # http://localhost:4200
```

The dev server forwards `/api` to `http://localhost:3000`, where the API would run. The checks need no backend:

```bash
npm test         # unit tests for the app and the proxy
npm run check    # lint, types, tests and a production build
```

## Project structure

```
CLAUDE.md, .claude/                  instructions, agents, skills and hooks for AI agents
functions/api/                       Cloudflare Pages Function, the /api proxy
public/                              security headers, redirects
src/app/pages/                       one folder per page, the shared list controller
src/app/components/                  layouts, dialogs, shared controls
src/app/components/assistant-chat/   the chat: adapter, store, drafts
src/app/services/                    HTTP, session and list state (signals)
tests/functions/                     tests for the proxy
docs/specs/                          feature specs with acceptance criteria
docs/design-system.md                colours, type and component patterns
```
