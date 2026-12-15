---
name: portal-rxjs
description: RxJS rules for gravis-portal. Use when writing, changing or reviewing Angular code that does anything asynchronous - HTTP calls, services returning Observables, subscriptions, debounce and timers, cancellation, form submits, dialog results - or the Vitest specs for it.
---

# RxJS in gravis-portal

One asynchronous flow is **one pipeline**: a trigger, operators, one `subscribe` at the very end. RxJS
carries everything that happens over time; signals hold state and feed templates.

Where `angular-developer` disagrees, this skill wins: it recommends `httpResource` / `resource` for reads,
while this project has one way to load data, `HttpClient` + operators + `LoadStatus`.

## Who does what

| Layer | Job |
|---|---|
| Service (`src/app/services/`) | Returns a cold `Observable`. Writes its own signals inside the pipe (`tap`, `catchError`). Leaves subscribing to the caller. |
| Component | Owns the triggers (a `Subject` is only ever a trigger: `retryList$`, `submit$`, `typed$`), builds the pipeline, subscribes once, ends it with `takeUntilDestroyed`. |
| `subscribe` callback | A **synchronous sink**: set a signal, show a snackbar, close a dialog, move focus. `router.navigate()` is fine as the last statement, when nothing waits for it. |

Anything else that takes time (another request, a method returning an Observable, a dialog result, a
timer, a Promise) belongs upstream, as the inner Observable of a flattening operator.

## Pick the operator

| Situation | Operator |
|---|---|
| Read where only the latest answer matters: list, search, route param | `switchMap` |
| Write (POST, PUT, DELETE) | `concatMap` |
| Write the user can fire twice: form submit, button | `exhaustMap` |
| Several triggers for one write: autosave and a Save button | `merge(auto$, manual$)` into one `concatMap`, so the latest value arrives last |
| Independent requests in parallel | `mergeMap`; `forkJoin` when all results are needed together |
| Pause after typing | `debounceTime`, then read the current value from its signal instead of cancelling the pause |
| Skip a repeated value | a `signal` does it already; `distinctUntilChanged` only when every change goes through that stream, resets included |
| Delay, or a spinner that appears late | `timer` + `takeUntil` |

`switchMap` aborts the previous XHR. For a read that is the point: it replaces request counters and
manual `unsubscribe`. A write may already be applied on the server when it is aborted, so the operator
that wraps a write is one of the other two; upstream of the write `switchMap` is fine.

## Where `takeUntilDestroyed` goes

Every pipeline in a component has it. Its position decides what leaving the page does:

- **Read: last operator.** Leaving the page cancels the request.
- **Write: right before the flattening operator.** Leaving the page stops new triggers, while the request
  already sent runs to completion and its inner `tap` still updates the store and shows the snackbar.

A write can outlive its component, so split its result: state that must be right either way (store,
snackbar, last saved value) goes into the inner `tap` / `catchError`; the sink only touches the view and
checks the component's `destroyed` flag first.
Auth steps (`pages/auth/`) keep `takeUntilDestroyed` last: a late answer would sign the user in and navigate
away from the page they have moved to. Sign-out is an ordinary write: it runs to completion and reloads.

## Recipe: read

```ts
// service
loadCards(id: string): Observable<CardsMap> {
  return defer(() => {
    this.status.set('loading');
    return this.http.get<CardsMap>(`${API_URL}/${id}`).pipe(
      tap((cards) => {
        this.cards.set(cards);
        this.status.set('loaded');
      }),
      catchError(() => {
        this.status.set('error');
        return EMPTY;
      }),
    );
  });
}

// page
merge(categoryId$, this.retryList$.pipe(map(() => this.categoryId()))).pipe(
  switchMap((id) => this.cardsService.loadCards(id)),
  takeUntilDestroyed(this.destroyRef),
).subscribe();
```

- Retry needs its own `Subject`: `toObservable(signal)` stays silent when the value has not changed.
- Reads that replace each other on screen (page, order, search of one list) are one pipeline: describe the
  request as one `computed` with `equal`, so one action gives one GET (`pages/list-page-controller.ts`).
  Reads that live side by side are separate pipelines, so one never cancels the other.
- A guard such as "ignore Retry while a search is running" is a `filter` before `switchMap`; returning
  `EMPTY` from inside it would cancel the running request.
- State that means "in flight" is cleared in `finalize`: an unsubscribed request never reaches `tap`.

## Recipe: write from a form or dialog

```ts
this.submit$.pipe(
  takeUntilDestroyed(),
  exhaustMap((value) =>
    this.data.save(value).pipe(
      catchError((err) => {
        this.showError(err);
        return EMPTY;
      }),
    ),
  ),
).subscribe((saved) => this.close(saved));
```

## Recipe: write after a dialog

```ts
this.dialog.open(ConfirmDialog, config).afterClosed().pipe(
  filter((confirmed: boolean) => confirmed),
  takeUntilDestroyed(this.destroyRef),
  concatMap(() => this.remove(id)),
).subscribe();
```

`remove(id)` is the request with its own `tap` and `catchError`; capture `categoryId` before sending it.

## Errors

- `catchError` sits on the **inner** Observable. On the outer pipe the first failure ends the pipeline: the
  next submit, keystroke or Retry does nothing.
- Every failure reaches the user before `return EMPTY`: `LoadStatus` `error` + Retry for reads, snackbar or
  form text for writes.
- Requests run once. Retrying is the user's button, so leave `retry` out.

## Promises

An Observable stays an Observable. A Promise appears only where the platform API demands one:

- Web Locks: `refresh()` and `changePassword()` in `auth.ts`, and `auth-lock.ts`. Unsubscribing there must
  not abort a request that rotates the cookie.
- `import()` in routes, `functions/` (no RxJS there), specs.

The only subscription outside a component is `route-focus.ts`, an app-wide router listener. Both lists are
closed. If a task seems to need a new exception, keep to the rules and describe the case in your report.

## Specs

Vitest fake timers for time, `HttpTestingController` for requests. RxJS `timer` and `debounceTime` run on
`setInterval` and `Date`, so a `toFake` list must include `setInterval`, `clearInterval` and `Date`. Cover
what the operators promise:

- read: a newer trigger cancels the older request (`req.cancelled` is `true`), and so does `fixture.destroy()`;
- write: after `fixture.destroy()` `req.cancelled` is `false`, and flushing it still updates the store;
- error: after a failed request the same trigger fires a new one.

## Before you hand over

ESLint catches nested subscribes, Promises, `subscribe` in services and a missing `takeUntilDestroyed`.
Check by eye, for every `.subscribe(` in your diff, what it cannot see: the callback is a synchronous sink,
`takeUntilDestroyed` is in the right position, the inner request has `catchError`.
