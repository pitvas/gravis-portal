import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { FakeAssistantServer, settle, until } from '../../testing/fake-assistant-server';
import { stubWebStorage } from '../../testing/memory-storage';
import { AuthService } from '../../services/auth';
import { CardsService } from '../../services/cards';
import { CategoryService } from '../../services/category';
import { AssistantDraft, AssistantTurn } from './assistant-model';
import { AssistantStore } from './assistant-store';

@Component({ template: '' })
class Blank {}

// Те же сценарии, но с настоящими CategoryService и CardsService: проверяем, что на сервер уходят
// именно те запросы, которые обещает спека (один POST на Create, чтение без записи).
describe('AssistantStore с настоящими сервисами', () => {
  let server: FakeAssistantServer;
  let store: AssistantStore;
  let http: HttpTestingController;
  let cardsChanged: unknown[];
  let categoriesChanged: unknown[];

  interface Category {
    id: string;
    name: string;
  }

  // Ждёт GET списка категорий (проверка id или имя открытой категории) и отвечает на него.
  async function answerList(items: Category[]): Promise<void> {
    let found: TestRequest[] = [];
    await until(() => {
      found = http.match((r) => r.url === '/api/categories');
      return found.length > 0;
    }, 'categories request');
    expect(found.length).toBe(1);
    found[0].flush({ items, page: 1, limit: 100, total: items.length });
  }

  // Отправляет сообщение; если ход должен запросить список категорий, отвечает на этот запрос.
  async function ask(text: string, list?: Category[]): Promise<AssistantTurn> {
    store.send(text);
    const turn = store.turns().at(-1)!;
    if (list) await answerList(list);
    await until(() => !turn.inFlight(), 'turn finished');
    return turn;
  }

  async function draftFor(args: object): Promise<AssistantDraft> {
    server.respond(
      (r) => r.toolCall('p1', 'propose_cards', args).finish(),
      (r) => r.reply('ok'),
    );
    const turn = await ask('q', [{ id: 'c1', name: 'Food' }]);
    const part = turn.parts().find((p) => p.kind === 'draft');
    if (part?.kind !== 'draft') throw new Error('no draft');
    return part.draft;
  }

  beforeEach(() => {
    stubWebStorage();
    server = new FakeAssistantServer();
    vi.stubGlobal('fetch', server.fetch);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', component: Blank }]),
        AssistantStore,
      ],
    });
    TestBed.inject(AuthService).token.set('t1');
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(AssistantStore);
    cardsChanged = [];
    categoriesChanged = [];
    TestBed.inject(CardsService).changed$.subscribe((c) => cardsChanged.push(c));
    TestBed.inject(CategoryService).changed$.subscribe((c) => categoriesChanged.push(c));
  });

  afterEach(() => {
    http.verify();
    vi.unstubAllGlobals();
  });

  it('propose_cards не делает запросов на запись: только проверка категории', async () => {
    const draft = await draftFor({
      categoryId: 'c1',
      newCategoryName: '',
      cards: [{ title: 'a', definition: 'b', notes: '' }],
    });
    expect(draft.state()).toBe('active');
    http.expectNone((r) => r.method !== 'GET');
  });

  it('Create в существующую категорию: ровно один POST batch, двойной клик второго не даёт', async () => {
    const draft = await draftFor({
      categoryId: 'c1',
      newCategoryName: '',
      cards: [
        { title: 'knife', definition: 'blade', notes: 'sharp' },
        { title: 'spoon', definition: 'scoop', notes: '' },
      ],
    });
    store.removeCard(draft, draft.cards()[1].key);
    store.saveDraft(draft);
    store.saveDraft(draft);

    const req = http.expectOne('/api/cards/c1/batch');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      cards: [{ title: 'knife', definition: 'blade', notes: 'sharp' }],
    });
    expect(draft.state()).toBe('saving');
    req.flush({ items: [{ id: 'k1', title: 'knife', definition: 'blade', notes: 'sharp' }] });
    expect(draft.state()).toBe('saved');
    expect(draft.saved()).toEqual({ count: 1, categoryId: 'c1', categoryName: 'Food' });
    // Страница перезапросит список один раз: по одному changed$ на всю пачку.
    expect(cardsChanged).toEqual([{ kind: 'add', id: 'k1', categoryId: 'c1' }]);
    await settle();
  });

  it('Create в новую категорию: один POST with-cards', async () => {
    server.respond(
      (r) =>
        r
          .toolCall('p1', 'propose_cards', {
            categoryId: '',
            newCategoryName: 'Fruit',
            cards: [{ title: 'apple', definition: 'red', notes: '' }],
          })
          .finish(),
      (r) => r.reply('ok'),
    );
    const turn = await ask('q');
    const part = turn.parts().find((p) => p.kind === 'draft');
    const draft = part?.kind === 'draft' ? part.draft : null;
    expect(draft?.target).toEqual({ kind: 'new', categoryName: 'Fruit' });

    store.saveDraft(draft!);
    store.saveDraft(draft!);
    const req = http.expectOne('/api/categories/with-cards');
    expect(req.request.body).toEqual({
      name: 'Fruit',
      cards: [{ title: 'apple', definition: 'red' }],
    });
    req.flush({
      category: { id: 'n1', name: 'Fruit' },
      items: [{ id: 'k1', title: 'apple', definition: 'red', notes: '' }],
    });
    expect(draft!.saved()).toEqual({ count: 1, categoryId: 'n1', categoryName: 'Fruit' });
    expect(categoriesChanged).toEqual([{ kind: 'add', id: 'n1' }]);
  });

  it('404 при сохранении: категории больше нет, повторного запроса нет', async () => {
    const draft = await draftFor({
      categoryId: 'c1',
      newCategoryName: '',
      cards: [{ title: 'a', definition: 'b', notes: '' }],
    });
    store.saveDraft(draft);
    http
      .expectOne('/api/cards/c1/batch')
      .flush({ error: 'not found' }, { status: 404, statusText: 'Not Found' });
    expect(draft.state()).toBe('gone');
    store.saveDraft(draft);
    http.expectNone('/api/cards/c1/batch');
    expect(cardsChanged).toEqual([]);
  });

  it('открытая категория: имя запрашивается ровно одним GET /api/categories', async () => {
    await TestBed.inject(Router).navigateByUrl('/category/c1/cards');
    server.respond((r) => r.reply('ok'));
    const turn = await ask('q', [{ id: 'c1', name: 'Food' }]);
    expect(turn.state()).toBe('done');
    expect(server.last.sent[0].content).toContain('Open category: {"id":"c1","name":"Food"}');
  });
});
