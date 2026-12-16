import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { MediaMatcher } from '@angular/cdk/layout';
import { Router, provideRouter } from '@angular/router';
import { AssistantChat } from '../components/assistant-chat/assistant-chat';
import { AssistantStore } from '../components/assistant-chat/assistant-store';
import { AssistantPanelState } from '../services/assistant-panel';
import { AuthService } from '../services/auth';
import { FakeAssistantServer, FakeRequest, until } from './fake-assistant-server';
import { stubWebStorage } from './memory-storage';

@Component({ template: '' })
class Blank {}

// Общий стенд для DOM-тестов чата: настоящие хранилище, компоненты, роутер и HttpClient (с
// HttpTestingController), поддельный только fetch к /api/assistant. Тесты действуют как
// пользователь: печатают в поле, нажимают кнопки, читают DOM.
export class ChatHarness {
  readonly server = new FakeAssistantServer();
  readonly panel: AssistantPanelState;
  readonly http: HttpTestingController;
  readonly router: Router;
  readonly fixture: ComponentFixture<AssistantChat>;

  private constructor(coarse: boolean) {
    stubWebStorage();
    vi.stubGlobal('fetch', this.server.fetch);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', component: Blank }]),
        AssistantPanelState,
        // Сенсорный экран: (pointer: coarse) совпадает, и «цель ввода» — заголовок панели.
        ...(coarse
          ? [
              {
                provide: MediaMatcher,
                useValue: {
                  matchMedia: (query: string) => ({ matches: query.includes('coarse') }),
                },
              },
            ]
          : []),
      ],
    });
    TestBed.inject(AuthService).token.set('t1');
    this.panel = TestBed.inject(AssistantPanelState);
    this.http = TestBed.inject(HttpTestingController);
    this.router = TestBed.inject(Router);
    this.fixture = TestBed.createComponent(AssistantChat);
  }

  // url — адрес, на котором «открыта» страница (от него зависят подсказки и ссылка Open category).
  static async create(
    options: { url?: string; open?: boolean; coarse?: boolean } = {},
  ): Promise<ChatHarness> {
    const harness = new ChatHarness(options.coarse === true);
    if (options.url) await harness.router.navigateByUrl(options.url);
    if (options.open !== false) harness.panel.show();
    document.body.appendChild(harness.el);
    await harness.render();
    return harness;
  }

  destroy(): void {
    this.el.remove();
    vi.unstubAllGlobals();
  }

  get el(): HTMLElement {
    return this.fixture.nativeElement as HTMLElement;
  }

  // Хранилище чата: тесты читают его состояние, но действуют через DOM.
  get store(): AssistantStore {
    return this.fixture.debugElement.injector.get(AssistantStore);
  }

  get chat(): AssistantChat {
    return this.fixture.componentInstance;
  }

  async render(): Promise<void> {
    this.fixture.detectChanges();
    await this.fixture.whenStable();
    this.fixture.detectChanges();
  }

  async waitFor(condition: () => boolean, what: string): Promise<void> {
    await until(() => {
      this.fixture.detectChanges();
      return condition();
    }, what);
    await this.render();
  }

  q<T extends HTMLElement = HTMLElement>(selector: string): T | null {
    return this.el.querySelector<T>(selector);
  }

  qa<T extends HTMLElement = HTMLElement>(selector: string): T[] {
    return [...this.el.querySelectorAll<T>(selector)];
  }

  // Видимый текст блока без лишних пробелов.
  // Иконки Material (ligature-текст «error») в видимый текст не входят.
  text(root: ParentNode = this.el): string {
    const copy = (root as Node).cloneNode(true) as Element;
    copy.querySelectorAll('mat-icon').forEach((icon) => icon.remove());
    return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  button(label: string, root: ParentNode = this.el): HTMLButtonElement | null {
    return [...root.querySelectorAll('button')].find((b) => this.text(b) === label) ?? null;
  }

  get field(): HTMLTextAreaElement {
    return this.q<HTMLTextAreaElement>('textarea')!;
  }

  // Send и Stop — одна кнопка рядом с полем.
  get action(): HTMLButtonElement {
    return this.field.closest('div.items-end')!.querySelector('button')!;
  }

  get announcement(): string {
    return this.panel.announcement().replaceAll(String.fromCharCode(0xa0), '');
  }

  type(value: string): void {
    this.field.value = value;
    this.field.dispatchEvent(new Event('input', { bubbles: true }));
    this.fixture.detectChanges();
  }

  // Печатает и нажимает Send, не ожидая сервера.
  submit(message: string): void {
    this.field.focus();
    this.type(message);
    this.action.click();
  }

  // Печатает и нажимает Send; ждёт, пока запрос дойдёт до сервера.
  async send(message: string): Promise<FakeRequest> {
    const before = this.server.requests.length;
    this.submit(message);
    await this.waitFor(() => this.server.requests.length > before, 'request to server');
    return this.server.last;
  }

  // Ответ пришёл целиком (поле снова Send), фокус и DOM обновлены.
  async finished(): Promise<void> {
    await this.waitFor(
      () => !this.q('textarea') || this.text(this.action) === 'Send',
      'reply finished',
    );
  }

  // Сообщение и готовый ответ одной репликой.
  async ask(message: string, ...reply: string[]): Promise<void> {
    this.server.respond((r) => r.reply(...reply));
    await this.send(message);
    await this.finished();
  }

  // GET списка категорий от хранилища (проверка id и имя открытой категории): отвечаем на него.
  async answerCategories(items: { id: string; name: string }[]): Promise<void> {
    let found: TestRequest[] = [];
    await until(() => {
      found = this.http.match((r) => r.url === '/api/categories');
      return found.length > 0;
    }, 'categories request');
    found[0].flush({ items, page: 1, limit: 100, total: items.length });
  }

  // Ответ модели с черновиком: вызов propose_cards, затем завершающий текст (второй запрос хода).
  draft(args: object, closing = 'ok'): this {
    this.server.respond(
      (r) => r.toolCall('p1', 'propose_cards', args).finish(),
      (r) => r.reply(closing),
    );
    return this;
  }
}

export function card(title: string, definition = `${title} def`, notes = ''): object {
  return { title, definition, notes };
}
