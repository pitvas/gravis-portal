import { Component, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { provideHttpClient, withXhr } from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { MatDialog } from '@angular/material/dialog';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of } from 'rxjs';
import { Cards } from '../pages/cards/cards';
import { Category } from '../pages/category/category';
import { NotifyService } from '../services/notify';
import { SearchService } from '../services/search';

// Общий каркас страниц-списков (категории и карточки) для тестов с настоящим Router: половина
// рисков здесь в адресе и истории, поэтому заглушек вместо Router нет.

export interface Kind {
  name: 'categories' | 'cards';
  component: Type<unknown>;
  url: string;
  api: string;
  // Во что превращается запись: `n` — номер.
  item(n: number): Record<string, unknown>;
  label(n: number): string;
  one: string;
  many: string;
  addText: string;
  sortKey: string;
  // Элемент записи, на который уходит фокус (ссылка строки / Edit).
  focusSelector(n: number): string;
  deleteLabel(n: number): string;
  editLabel(n: number): string;
  // Адреса записей и тело записи.
  createUrl: string;
  recordUrl(n: number): string;
  payload: Record<string, unknown>;
}

export const CATEGORY_KIND: Kind = {
  name: 'categories',
  component: Category,
  url: '/category',
  api: '/api/categories',
  item: (n) => ({ id: `i${n}`, name: `Item ${n}` }),
  label: (n) => `Item ${n}`,
  one: 'category',
  many: 'categories',
  addText: 'Add Category',
  sortKey: 'gravis.sort.categories',
  focusSelector: (n) => `a[data-id="i${n}"]`,
  deleteLabel: (n) => `Delete category Item ${n}`,
  editLabel: (n) => `Edit category Item ${n}`,
  createUrl: '/api/categories',
  recordUrl: (n) => `/api/categories/i${n}`,
  payload: { name: 'New' },
};

export const CARDS_KIND: Kind = {
  name: 'cards',
  component: Cards,
  url: '/category/c1/cards',
  api: '/api/cards/c1',
  item: (n) => ({ id: `i${n}`, title: `Item ${n}`, definition: `def ${n}`, notes: '' }),
  label: (n) => `Item ${n}`,
  one: 'card',
  many: 'cards',
  addText: 'Add Card',
  sortKey: 'gravis.sort.cards',
  focusSelector: (n) => `button[data-id="i${n}"]`,
  deleteLabel: (n) => `Delete card Item ${n}`,
  editLabel: (n) => `Edit card Item ${n}`,
  createUrl: '/api/cards/c1',
  recordUrl: (n) => `/api/cards/c1/i${n}`,
  payload: { title: 'New', definition: 'def', notes: '' },
};

@Component({ template: '' })
export class Dummy {}

export interface DialogConfig {
  role?: string;
  ariaDescribedBy?: string;
  restoreFocus?: unknown;
  data: { message?: string; quiz?: boolean; load: () => Observable<unknown[]> };
}

export interface ReplyOptions {
  page?: number;
  total?: number;
  totalAll?: number;
}

export class ListPageHarness {
  readonly http = TestBed.inject(HttpTestingController);
  readonly location = TestBed.inject(Location);
  readonly router = TestBed.inject(Router);
  readonly search = TestBed.inject(SearchService);
  harness!: RouterTestingHarness;
  main!: HTMLElement;

  constructor(
    readonly kind: Kind,
    readonly open: ReturnType<typeof vi.fn>,
    readonly success: ReturnType<typeof vi.fn>,
    readonly error: ReturnType<typeof vi.fn>,
  ) {}

  get el(): HTMLElement {
    return this.harness.routeNativeElement as HTMLElement;
  }

  async settle(): Promise<void> {
    this.harness.detectChanges();
    await this.harness.fixture.whenStable();
    this.harness.detectChanges();
  }

  async enter(url = this.kind.url): Promise<void> {
    if (!this.harness) {
      this.harness = await RouterTestingHarness.create();
      // Без начальной навигации роутер не слушает popstate, и «Назад» в тесте ничего бы не делало.
      this.router.setUpLocationChangeListener();
      // Как в MainLayout: страница скроллится внутри ближайшего <main>, а не окна.
      const host = this.harness.fixture.nativeElement as HTMLElement;
      this.main = document.createElement('main');
      host.parentElement?.insertBefore(this.main, host);
      this.main.appendChild(host);
    }
    await this.harness.navigateByUrl(url, this.kind.component as Type<unknown>);
    await this.settle();
  }

  get path(): string {
    return this.location.path();
  }

  // «Назад» браузера: popstate приходит асинхронно.
  async back(): Promise<void> {
    this.location.back();
    await new Promise((resolve) => setTimeout(resolve, 30));
    await this.settle();
  }

  // Ровно один GET списка: проверяет и параметры.
  get(
    expected: { page?: number; sort?: string; q?: string | null; limit?: number } = {},
  ): TestRequest {
    const req = this.http.expectOne((r) => r.method === 'GET' && r.url === this.kind.api);
    if (expected.page !== undefined)
      expect(req.request.params.get('page')).toBe(String(expected.page));
    expect(req.request.params.get('limit')).toBe(String(expected.limit ?? 12));
    if (expected.sort !== undefined) expect(req.request.params.get('sort')).toBe(expected.sort);
    if (expected.q === null) expect(req.request.params.has('q')).toBe(false);
    else if (expected.q !== undefined) expect(req.request.params.get('q')).toBe(expected.q);
    return req;
  }

  noGet(): void {
    this.http.expectNone((r) => r.method === 'GET' && r.url === this.kind.api);
  }

  pending(): TestRequest[] {
    return this.http.match((r) => r.method === 'GET' && r.url === this.kind.api);
  }

  body(ids: number[], options: ReplyOptions = {}): Record<string, unknown> {
    const total = options.total ?? ids.length;
    return {
      items: ids.map((n) => this.kind.item(n)),
      page: options.page ?? 1,
      limit: 12,
      total,
      ...(this.kind.name === 'cards' ? { totalAll: options.totalAll ?? total } : {}),
    };
  }

  async reply(req: TestRequest, ids: number[], options: ReplyOptions = {}): Promise<void> {
    req.flush(this.body(ids, options));
    await this.settle();
  }

  async fail(req: TestRequest): Promise<void> {
    req.flush(null, { status: 500, statusText: 'Server Error' });
    await this.settle();
  }

  // Открывает страницу и отвечает на первый запрос.
  async load(ids: number[], options: ReplyOptions = {}, url?: string): Promise<void> {
    await this.enter(url);
    await this.reply(this.get(), ids, options);
  }

  range(from: number, count: number): number[] {
    return Array.from({ length: count }, (_, i) => from + i);
  }

  q<T extends Element = HTMLElement>(selector: string): T | null {
    return this.el.querySelector<T>(selector);
  }

  get results(): HTMLElement {
    return this.q('div[tabindex="-1"]')!;
  }

  get status(): string {
    return this.q('[role="status"]')!.textContent!.trim();
  }

  get labels(): string[] {
    return [...this.el.querySelectorAll('ul[role="list"] > li')]
      .filter((li) => li.parentElement!.closest('nav') === null)
      .map((li) => li.textContent!.replace(/\s+/g, ' ').trim());
  }

  get select(): HTMLSelectElement | null {
    return this.q('select#sort-order');
  }

  get pagerNav(): HTMLElement | null {
    return this.q('nav[aria-label="Pagination"]');
  }

  pageButton(n: number): HTMLButtonElement {
    return this.pagerNav!.querySelector<HTMLButtonElement>(`button[aria-label="Page ${n}"]`)!;
  }

  button(label: string): HTMLButtonElement {
    return [...this.el.querySelectorAll('button')].find(
      (b) => b.getAttribute('aria-label') === label || b.textContent!.includes(label),
    )!;
  }

  async click(button: HTMLElement): Promise<void> {
    button.click();
    await this.settle();
  }

  async choose(value: string): Promise<void> {
    const select = this.select!;
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await this.settle();
  }

  async applySearch(query: string): Promise<void> {
    this.search.apply(query);
    await this.settle();
  }

  // Вызов MatDialog.open по номеру: компонент и конфиг.
  dialogCall(index = 0): [unknown, DialogConfig] {
    const call = this.open.mock.calls[index] as [unknown, DialogConfig];
    return call;
  }

  // Последний вызов диалога: запись выполняет его data.save.
  dialogData<T>(): T {
    const call = this.open.mock.calls.at(-1)!;
    const config = call[1] as { data: T };
    return config.data;
  }
}

// Настраивает TestBed и отдаёт каркас. Диалог и snackbar — заглушки (их проверяют отдельно),
// Router, адрес и история — настоящие.
export function setupListPage(kind: Kind): ListPageHarness {
  const open = vi.fn();
  open.mockReturnValue({ afterClosed: (): Observable<boolean> => of(true) });
  const success = vi.fn();
  const error = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: MatDialog, useValue: { open } },
      { provide: NotifyService, useValue: { success, error } },
      provideRouter([
        { path: 'category', component: Category },
        { path: 'category/:id/cards', component: Cards },
        { path: 'other', component: Dummy },
      ]),
      provideHttpClient(withXhr()),
      provideHttpClientTesting(),
    ],
  });
  return new ListPageHarness(kind, open, success, error);
}
