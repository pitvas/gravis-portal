import {
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  Observable,
  Subject,
  defaultIfEmpty,
  defer,
  distinctUntilChanged,
  filter,
  map,
  merge,
  of,
  switchMap,
} from 'rxjs';
import { ListPage, PAGE_SIZE, SortOrder } from '../services/list-page';
import { ListSort } from '../services/list-sort';
import { ListReason, ListRequest, ListState } from '../services/list-state';
import { SearchScope, SearchService } from '../services/search';

// Что запрашивает страница. Одним значением с `equal`: изменения одного тика (порядок и
// страница при смене порядка, категория и запрос при смене :id) дают один запрос, а адрес,
// пришедший позже и совпавший с целью, не даёт ни одного.
interface Target {
  id: string;
  page: number;
  sort: SortOrder;
  query: string;
}

const sameTarget = (a: Target, b: Target): boolean =>
  a.id === b.id && a.page === b.page && a.sort === b.sort && a.query === b.query;

// Что было причиной смены страницы: от него зависит, куда пойдут прокрутка и фокус после ответа.
interface Intent {
  kind: 'page' | 'back';
  // Элемент, с которого всё началось (нажатая кнопка переключателя): его фокус не «чужой».
  origin: Element | null;
}

// Что сделать с фокусом после перезапроса, который вызвала операция над записью.
type FocusPlan = { kind: 'edit'; id: string } | { kind: 'delete'; index: number; page: number };

interface Settled<R> {
  // null — запрос упал (ошибку ListState гасит внутри и наружу не отдаёт).
  response: R | null;
  target: Target;
  reason: ListReason;
}

export interface ListChange {
  kind: 'add' | 'edit' | 'delete';
  id: string;
  // У карточек — категория записи: чужой категории страница не перезапрашивается.
  categoryId?: string;
}

export interface ListPageConfig<T extends { id: string }, R extends ListPage<T>> {
  scope: Exclude<SearchScope, null>;
  // Для текстов live-региона: «category» / «categories».
  noun: { one: string; many: string };
  state: ListState<T>;
  sort: ListSort;
  // loadPage сервиса: холодный Observable, который ведёт ListState (успех — ответ, ошибка — пусто).
  load: (id: string, request: ListRequest) => Observable<R>;
  changed$: Observable<ListChange>;
  // Категория списка (у карточек — :id маршрута); у списка категорий нет.
  id$?: Observable<string>;
  // Уход со страницы: сервис обнуляется, чтобы следующий вход начался со спиннера.
  reset: () => void;
  // Смена категории, страницы, порядка или запроса (но не перезапрос после операции).
  onNavigate?: () => void;
  elements: {
    results: () => HTMLElement | undefined;
    add: () => HTMLElement | undefined;
    // Главный фокусируемый элемент каждой записи (ссылка строки, «Edit …»), в порядке списка.
    rows: () => readonly HTMLElement[];
    // Кнопка «Edit …» записи по id (у категорий это не тот элемент, что в rows).
    edit: (id: string) => HTMLElement | undefined;
  };
}

// Номер страницы из адреса; мусор (`abc`, `0`, `-1`, `1.5`, больше 99999) — первая страница.
export function parsePage(raw: string | null): number {
  return raw !== null && /^[1-9]\d{0,4}$/.test(raw) ? Number(raw) : 1;
}

// Общая логика страниц категорий и карточек: цель запроса, адрес, повтор, перезапрос после
// операций, фокус и текст live-региона. Создаётся в конструкторе страницы (нужен контекст
// внедрения); страница держит только разметку и диалоги. Одна подписка на чтение со switchMap.
export class ListPageController<T extends { id: string }, R extends ListPage<T>> {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly search = inject(SearchService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  readonly id = signal('');
  // Страница полного списка: зеркало адреса плюс то, что страница поставила сама (клик, сброс).
  private readonly listPage = signal(1);
  // Страница найденного живёт в памяти и привязана к своему запросу: новый запрос — первая.
  private readonly searchPos = signal({ query: '', page: 1 });
  // Порядок сменили во время поиска: при очистке открываем первую страницу и убираем `page`.
  private readonly sortChanged = signal(false);

  private readonly target = computed<Target>(
    () => {
      const query = this.search.query();
      const searchPos = this.searchPos();
      const page = query
        ? searchPos.query === query
          ? searchPos.page
          : 1
        : this.sortChanged()
          ? 1
          : this.listPage();
      return { id: this.id(), page, sort: this.cfg.sort.order(), query };
    },
    { equal: sameTarget },
  );

  // Страница, подсвеченная в переключателе: запрошенная, но пока экран показывает чужой
  // запрос (поиск ещё не ответил), остаётся страница того, что на экране.
  readonly page = computed(() => {
    const target = this.target();
    return target.query === this.cfg.state.query() ? target.page : this.cfg.state.page();
  });
  readonly pages = computed(() => {
    const total = this.cfg.state.total();
    return total ? Math.ceil(total / PAGE_SIZE) : 0;
  });
  // Строка числа и порядка: пока total не приходил и при total 0 её нет; выбор — от двух записей
  // по последнему известному total (на время запроса он не пропадает).
  readonly showBar = computed(() => (this.cfg.state.knownTotal() ?? 0) > 0);
  readonly sortable = computed(() => (this.cfg.state.knownTotal() ?? 0) >= 2);

  // Постоянный live-регион: пишется событиями, а не считается от состояния, иначе после
  // молчаливого перезапроса текст не остался бы прежним.
  readonly statusMessage = signal('');

  private readonly retry$ = new Subject<void>();
  private readonly rerun$ = new Subject<ListReason>();

  private previous: Target | null = null;
  // Цель, которую страница выставила сама после ответа API (другой номер страницы): запроса
  // она не требует.
  private satisfied: Target | null = null;
  private forcedReason: ListReason | null = null;
  private intent: Intent | null = null;
  private plan: FocusPlan | null = null;
  private deleteMemo: { id: string; index: number; page: number } | null = null;
  // Последний известный параметр `page` адреса (строкой, как в адресе) и ожидаемая
  // «своя» навигация: её приход не считается «Назад»/«Вперёд».
  private urlParam: string | null | undefined = undefined;
  private ownNavigation: { param: string | null } | null = null;
  private firstUrl = true;

  constructor(private readonly cfg: ListPageConfig<T, R>) {
    (cfg.id$ ?? of('')).pipe(takeUntilDestroyed(this.destroyRef)).subscribe((id) => {
      this.id.set(id);
      // Смена категории сбрасывает запрос (область та же, поэтому Header сам этого не увидит).
      this.search.enter(cfg.scope);
      this.sortChanged.set(false);
    });

    this.route.queryParamMap
      .pipe(
        map((params) => params.get('page')),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((raw) => this.onUrlPage(raw));

    const fromTarget$ = toObservable(this.target).pipe(
      map((target) => {
        const previous = this.previous;
        this.previous = target;
        const skip = this.satisfied !== null && sameTarget(this.satisfied, target);
        this.satisfied = null;
        return { target, previous, skip };
      }),
      filter(({ skip }) => !skip),
      map(({ target, previous }) => ({ target, reason: this.reasonFor(previous, target) })),
      map((request) => ({ ...request, navigated: request.reason !== 'refresh' })),
    );
    const fromRerun$ = merge(
      this.rerun$,
      // Retry не отменяет запрос, который уже в пути.
      this.retry$.pipe(
        filter(() => this.cfg.state.pending() === null),
        map((): ListReason => 'load'),
      ),
    ).pipe(map((reason) => ({ target: this.target(), reason, navigated: false })));

    merge(fromTarget$, fromRerun$)
      .pipe(
        switchMap(({ target, reason, navigated }) => this.fetch(target, reason, navigated)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((settled) => this.settle(settled));

    cfg.changed$
      .pipe(
        filter((change) => change.categoryId === undefined || change.categoryId === this.id()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((change) => this.onChanged(change));

    // Спиннер вместо списка не оставляет фокус в body: фокус из списка (и из скрывшегося
    // переключателя) уходит на контейнер результата. Эффект компонента идёт до обновления шаблона.
    effect(
      () => {
        const loading = this.cfg.state.loading();
        const pagerShown = this.pages() >= 2;
        const results = this.cfg.elements.results();
        const active = document.activeElement;
        if (!results || !active) return;
        const inList = results.contains(active) && active !== results;
        const inHiddenPager = !pagerShown && !!active.closest('nav[aria-label="Pagination"]');
        if ((loading && inList) || inHiddenPager) results.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );

    this.destroyRef.onDestroy(() => cfg.reset());
  }

  // Клик по номеру или стрелке переключателя.
  onPage(page: number): void {
    if (page === this.page()) return;
    this.intent = { kind: 'page', origin: document.activeElement };
    const query = this.search.query();
    if (query) {
      this.searchPos.set({ query, page });
      return;
    }
    this.listPage.set(page);
    this.navigate(page === 1 ? null : String(page), false);
  }

  onSort(order: SortOrder): void {
    if (order === this.cfg.sort.order()) return;
    this.intent = null;
    const query = this.search.query();
    if (query) {
      this.sortChanged.set(true);
      this.searchPos.set({ query, page: 1 });
    } else {
      this.listPage.set(1);
      this.dropPageFromAddress();
    }
    this.cfg.sort.set(order);
  }

  onRetry(): void {
    this.retry$.next();
    // Кнопка Retry исчезает при переходе в loading, и фокус ушёл бы в body.
    this.focusResultsAfterRender();
  }

  // «Clear» в строке результатов (< 768 px): кнопка исчезает вместе с запросом.
  onClearSearch(): void {
    this.search.clear();
    this.focusResultsAfterRender();
  }

  // Индекс удаляемой записи запоминаем до ответа: после перезапроса фокус идёт на запись,
  // занявшую это место.
  beforeDelete(id: string): void {
    const index = this.cfg.state.items().findIndex((item) => item.id === id);
    this.deleteMemo = { id, index, page: this.cfg.state.page() };
  }

  private onUrlPage(raw: string | null): void {
    const first = this.firstUrl;
    this.firstUrl = false;
    const own = this.ownNavigation;
    this.ownNavigation = null;
    this.urlParam = raw;
    if (own && own.param === raw) return;
    // Чужой адрес: «Назад» / «Вперёд», ссылка. Во время поиска это сброс запроса.
    if (this.search.query()) {
      this.sortChanged.set(false);
      this.search.clear();
    }
    const page = parsePage(raw);
    if (!first && page !== this.listPage()) this.intent = { kind: 'back', origin: null };
    this.listPage.set(page);
  }

  private onChanged(change: ListChange): void {
    if (change.kind === 'edit') this.plan = { kind: 'edit', id: change.id };
    if (change.kind === 'delete') {
      const memo = this.deleteMemo;
      this.plan =
        memo && memo.id === change.id && memo.index >= 0
          ? { kind: 'delete', index: memo.index, page: memo.page }
          : null;
      this.deleteMemo = null;
    }
    if (change.kind === 'add') {
      this.plan = null;
      // Добавленная запись — на первой странице, при любом порядке.
      const query = this.search.query();
      if (query && this.target().page !== 1) {
        this.forcedReason = 'refresh';
        this.searchPos.set({ query, page: 1 });
        return;
      }
      if (!query && this.listPage() !== 1) {
        this.forcedReason = 'refresh';
        this.listPage.set(1);
        this.dropPageFromAddress();
        return;
      }
    }
    // Цель не меняется (или это правка/удаление): перезапрашиваем то, что выбрано сейчас, а не
    // то, что показано, чтобы не съесть уже сделанный клик по странице.
    this.rerun$.next('refresh');
  }

  private reasonFor(previous: Target | null, target: Target): ListReason {
    const forced = this.forcedReason;
    this.forcedReason = null;
    if (forced) return forced;
    if (previous && (previous.id !== target.id || previous.query !== target.query)) {
      this.intent = null;
      return 'load';
    }
    if (previous && previous.sort !== target.sort) return 'sort';
    return 'load';
  }

  private fetch(target: Target, reason: ListReason, navigated: boolean): Observable<Settled<R>> {
    return defer(() => {
      // Очистка поиска после смены порядка: первая страница, и `page` уходит из адреса.
      if (!target.query && this.sortChanged()) {
        this.sortChanged.set(false);
        this.listPage.set(1);
        this.dropPageFromAddress();
      }
      if (navigated) this.cfg.onNavigate?.();
      this.announceStart(target, reason);
      const request: ListRequest = {
        page: target.page,
        sort: target.sort,
        query: target.query,
        reason,
      };
      // load — это loadPage сервиса: он уже ведёт ListState.run, второй раз его не оборачиваем.
      return this.cfg.load(target.id, request).pipe(
        map((response): Settled<R> => ({ response, target, reason })),
        // Ошибку ListState гасит внутри: пустое завершение — это она.
        defaultIfEmpty<Settled<R>, Settled<R>>({ response: null, target, reason }),
      );
    });
  }

  private announceStart(target: Target, reason: ListReason): void {
    const many = this.cfg.noun.many;
    // Перезапрос после операции молчит: об успехе говорит snackbar.
    if (reason === 'refresh') return;
    if (reason === 'sort') this.statusMessage.set(`Sorting ${many}`);
    else this.statusMessage.set(target.query ? `Searching ${many}` : `Loading ${many}`);
  }

  private settle({ response, target, reason }: Settled<R>): void {
    const many = this.cfg.noun.many;
    if (!response) {
      this.intent = null;
      this.plan = null;
      this.statusMessage.set(target.query ? `Could not search ${many}` : `Could not load ${many}`);
      return;
    }
    // Ответ уже на экране (его кладёт ListState), но цель могла уйти дальше: поправки адреса
    // и страницы относятся только к актуальной.
    if (!sameTarget(this.target(), target)) return;

    if (response.page !== target.page) {
      // API отдал другую страницу (запрошенной уже нет): цель исправляем без нового запроса.
      this.satisfied = { ...target, page: response.page };
      if (target.query) this.searchPos.set({ query: target.query, page: response.page });
      else this.listPage.set(response.page);
    }
    if (!target.query) {
      // Мусор в `page`, `?page=1` и исправленный номер приводим к адресу без шага в истории.
      const expected = response.page === 1 ? null : String(response.page);
      if (this.urlParam !== expected) this.navigate(expected, true);
    }

    // Перезапрос после операции итог не объявляет; исключение — прежняя ошибка или пустой
    // регион: прежний текст уже неверен.
    const current = this.statusMessage();
    const quiet = reason === 'refresh' && current !== '' && !current.startsWith('Could not');
    if (!quiet) this.statusMessage.set(this.successText(response, target.query));

    const intent = this.intent;
    const plan = this.plan;
    this.intent = null;
    this.plan = null;
    if (intent || plan) {
      afterNextRender(() => this.applyFocus(intent, plan, response), { injector: this.injector });
    }
  }

  private successText(response: R, query: string): string {
    const { one, many } = this.cfg.noun;
    const total = response.total;
    if (total === 0) return query ? `No ${many} found` : `No ${many} yet`;
    const pages = Math.ceil(total / PAGE_SIZE);
    const suffix = pages > 1 ? `, page ${response.page} of ${pages}` : '';
    return `${total} ${total === 1 ? one : many} ${query ? 'found' : 'loaded'}${suffix}`;
  }

  private applyFocus(intent: Intent | null, plan: FocusPlan | null, response: R): void {
    const results = this.cfg.elements.results();
    if (intent) {
      const main = results?.closest('main');
      if (main) main.scrollTop = 0;
    }
    // Чужой фокус не отбираем: пользователь мог уйти дальше, пока шёл запрос.
    const active = document.activeElement;
    const free = (extra?: Element | null): boolean =>
      !active || active === document.body || active === results || (!!extra && active === extra);

    if (plan) {
      if (!free()) return;
      const rows = this.cfg.elements.rows();
      if (plan.kind === 'edit') {
        (this.cfg.elements.edit(plan.id) ?? results)?.focus();
      } else if (this.cfg.state.items().length === 0) {
        (this.search.query() ? results : this.cfg.elements.add())?.focus();
      } else if (response.page !== plan.page) {
        results?.focus({ preventScroll: true });
      } else {
        (rows[Math.min(plan.index, rows.length - 1)] ?? results)?.focus();
      }
      return;
    }
    if (intent?.kind === 'page' && free(intent.origin)) results?.focus({ preventScroll: true });
  }

  private dropPageFromAddress(): void {
    if (this.urlParam !== null) this.navigate(null, true);
  }

  private navigate(param: string | null, replaceUrl: boolean): void {
    this.urlParam = param;
    this.ownNavigation = { param };
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page: param },
      queryParamsHandling: 'merge',
      replaceUrl,
    });
  }

  private focusResultsAfterRender(): void {
    afterNextRender(() => this.cfg.elements.results()?.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }
}
