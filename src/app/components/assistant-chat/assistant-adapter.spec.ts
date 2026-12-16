import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { FakeAssistantServer, settle, until } from '../../testing/fake-assistant-server';
import { stubWebStorage } from '../../testing/memory-storage';
import { AuthService, AuthUser } from '../../services/auth';
import {
  AdapterEvent,
  AssistantAdapter,
  AssistantToolHandlers,
  MAX_MODEL_REQUESTS,
} from './assistant-adapter';

const USER: AuthUser = { id: 'u1', email: 'a@b.co', firstName: 'Ann', lastName: 'Lee' };
const ask = (content: string) => ({ role: 'user' as const, content });

describe('AssistantAdapter', () => {
  let server: FakeAssistantServer;
  let auth: AuthService;
  let router: Router;
  let handlers: {
    [K in keyof AssistantToolHandlers]: ReturnType<typeof vi.fn<AssistantToolHandlers[K]>>;
  };
  let adapter: AssistantAdapter;
  let events: AdapterEvent[];

  const settled = () =>
    events.filter((e): e is Extract<AdapterEvent, { kind: 'settled' }> => e.kind === 'settled');

  beforeEach(() => {
    stubWebStorage();
    server = new FakeAssistantServer();
    vi.stubGlobal('fetch', server.fetch);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting(), provideRouter([])],
    });
    auth = TestBed.inject(AuthService);
    auth.token.set('t1');
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    handlers = {
      listCategories: vi.fn(() => of([{ id: 'c1', name: 'Food' }])),
      listCards: vi.fn(() => of([])),
      proposeCards: vi.fn(() => of({ status: 'shown', cards: 1 })),
    };
    adapter = TestBed.runInInjectionContext(() => new AssistantAdapter(handlers));
    events = [];
    adapter.events$.subscribe((event) => events.push(event));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('шлёт POST на /api/assistant с Bearer и историей, ответ приходит кусками', async () => {
    server.respond((req) => req.text('Hel'));
    adapter.run([ask('q1')]);
    await until(() => server.requests.length === 1, 'request');

    const req = server.last;
    expect(server.fetch.mock.calls[0][0]).toBe('/api/assistant');
    expect(req.headers.get('Authorization')).toBe('Bearer t1');
    expect(req.sent).toEqual([{ role: 'user', content: 'q1' }]);

    await until(() => lastText() === 'Hel', 'first chunk');
    req.text('lo').endText().finish();
    await until(() => settled().length === 1, 'settled');
    expect(lastText()).toBe('Hello');
    expect(settled()[0].error).toBeUndefined();
    expect(settled()[0].failure).toBeNull();
  });

  function lastText(): string | undefined {
    const snapshots = events.filter((e) => e.kind === 'messages');
    const messages = snapshots.at(-1)?.messages ?? [];
    const assistant = messages.filter((m) => m.role === 'assistant').at(-1);
    return assistant && typeof assistant.content === 'string' ? assistant.content : undefined;
  }

  describe('инструменты', () => {
    it('вызов исполняется на клиенте, результат уходит модели следующим запросом', async () => {
      server.respond(
        (req) => req.toolCall('t1', 'list_categories', { search: 'foo' }).finish(),
        (req) => req.reply('Done'),
      );
      adapter.run([ask('q')]);
      await until(() => settled().length === 1, 'settled');

      expect(handlers.listCategories).toHaveBeenCalledWith('foo');
      const second = server.requests[1];
      const tool = second.body.messages.find((m) => m.role === 'tool');
      expect(JSON.parse(tool!.content!)).toEqual([{ id: 'c1', name: 'Food' }]);
      expect(settled()[0].error).toBeUndefined();
    });

    it('list_cards и propose_cards получают свои аргументы', async () => {
      server.respond(
        (req) =>
          req
            .toolCall('t1', 'list_cards', { categoryId: 'c1' })
            .toolCall('t2', 'propose_cards', {
              categoryId: 'c1',
              newCategoryName: '',
              cards: [{ title: 'a', definition: 'b', notes: '' }],
            })
            .finish(),
        (req) => req.reply('ok'),
      );
      adapter.run([ask('q')]);
      await until(() => settled().length === 1, 'settled');
      expect(handlers.listCards).toHaveBeenCalledWith('c1');
      expect(handlers.proposeCards).toHaveBeenCalledWith({
        categoryId: 'c1',
        newCategoryName: '',
        cards: [{ title: 'a', definition: 'b', notes: '' }],
      });
    });

    it('аргументы не по схеме модель получает как ошибку, обработчик не вызывается', async () => {
      server.respond(
        (req) => req.toolCall('t1', 'list_categories', {}).finish(),
        (req) => req.reply('ok'),
      );
      adapter.run([ask('q')]);
      await until(() => settled().length === 1, 'settled');
      expect(handlers.listCategories).not.toHaveBeenCalled();
      const tool = server.requests[1].body.messages.find((m) => m.role === 'tool');
      expect(tool!.content).toContain('search');
    });

    it('Stop отменяет идущий инструмент: его Observable отписан, второй запрос не уходит', async () => {
      const pending = new Subject<unknown>();
      let unsubscribed = false;
      handlers.listCategories.mockReturnValue(
        new Observable((subscriber) => {
          const inner = pending.subscribe(subscriber);
          return () => {
            unsubscribed = true;
            inner.unsubscribe();
          };
        }),
      );
      server.respond((req) => req.toolCall('t1', 'list_categories', { search: '' }).finish());
      adapter.run([ask('q')]);
      await until(() => handlers.listCategories.mock.calls.length === 1, 'handler');

      adapter.stop();
      await until(() => unsubscribed, 'tool cancelled');
      pending.next([]);
      await settle();
      expect(server.calls).toBe(1);
    });
  });

  describe('401', () => {
    const FRESH = { token: 't2', user: USER };

    it('токен не менялся: один refresh и один повтор с новым токеном', async () => {
      server.respond({ status: 401 }, (req) => req.reply('ok'));
      const refresh = vi.spyOn(auth, 'refresh').mockImplementation(() => {
        auth.token.set('t2');
        return of(FRESH);
      });
      adapter.run([ask('q')]);
      await until(() => settled().length === 1, 'settled');

      expect(refresh).toHaveBeenCalledTimes(1);
      expect(server.calls).toBe(2);
      expect(server.last.headers.get('Authorization')).toBe('Bearer t2');
      expect(settled()[0].error).toBeUndefined();
    });

    it('токен уже сменился за время запроса: повтор сразу, refresh не нужен', async () => {
      // Пока запрос «в пути», другой запрос уже обновил токен.
      server.respond({ status: 401, onRespond: () => auth.token.set('t9') }, (req) =>
        req.reply('ok'),
      );
      const refresh = vi.spyOn(auth, 'refresh');
      adapter.run([ask('q')]);
      await until(() => settled().length === 1, 'settled');
      expect(refresh).not.toHaveBeenCalled();
      expect(authHeaders()).toEqual(['Bearer t1', 'Bearer t9']);
    });

    it('провал refresh: сессия очищена, sessionExpired, переход на логин, ход кончается ошибкой', async () => {
      server.respond({ status: 401 });
      const clear = vi.spyOn(auth, 'clearSession');
      vi.spyOn(auth, 'refresh').mockReturnValue(
        throwError(() => ({ status: 401, message: 'expired' })),
      );
      adapter.run([ask('q')]);
      await until(() => settled().length === 1, 'settled');

      expect(clear).toHaveBeenCalledTimes(1);
      expect(auth.sessionExpired()).toBe(true);
      expect(router.navigate).toHaveBeenCalledWith(['/auth/login']);
      expect(server.calls).toBe(1);
      expect(settled()[0].error).toBeDefined();
    });

    it('сетевой сбой refresh: сессия очищена, но «сессия истекла» не ставится', async () => {
      server.respond({ status: 401 });
      vi.spyOn(auth, 'refresh').mockReturnValue(throwError(() => new Error('offline')));
      adapter.run([ask('q')]);
      await until(() => settled().length === 1, 'settled');
      expect(auth.sessionExpired()).toBe(false);
      expect(router.navigate).toHaveBeenCalledWith(['/auth/login']);
    });

    it('повторный 401 после refresh — обычная ошибка ответа, второго refresh нет', async () => {
      server.respond({ status: 401 }, { status: 401 });
      const refresh = vi.spyOn(auth, 'refresh').mockImplementation(() => {
        auth.token.set('t2');
        return of(FRESH);
      });
      adapter.run([ask('q')]);
      await until(() => settled().length === 1, 'settled');
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(server.calls).toBe(2);
      expect(settled()[0].error).toBeDefined();
      expect(settled()[0].failure?.status).toBe(401);
      expect(router.navigate).not.toHaveBeenCalled();
    });

    function authHeaders(): (string | null)[] {
      return server.fetch.mock.calls.map(([, init]) =>
        new Headers(init!.headers).get('Authorization'),
      );
    }
  });

  describe('ошибки до потока', () => {
    it('429 с кодом и Retry-After: статус, код и секунды запомнены', async () => {
      server.respond({
        status: 429,
        body: { code: 'ASSISTANT_DAILY_LIMIT' },
        headers: { 'Retry-After': '3600' },
      });
      adapter.run([ask('q')]);
      await until(() => settled().length === 1, 'settled');
      expect(settled()[0].error).toBeDefined();
      expect(settled()[0].failure).toEqual({
        status: 429,
        code: 'ASSISTANT_DAILY_LIMIT',
        retryAfterSec: 3600,
      });
    });

    it('без Retry-After секунды null; дата вместо числа тоже null', async () => {
      server.respond(
        { status: 429, body: { code: 'ASSISTANT_DAILY_LIMIT' } },
        {
          status: 429,
          body: { code: 'ASSISTANT_DAILY_LIMIT' },
          headers: { 'Retry-After': 'Wed, 21 Oct 2026 07:28:00 GMT' },
        },
      );
      adapter.run([ask('q')]);
      await until(() => settled().length === 1, 'first');
      expect(settled()[0].failure?.retryAfterSec).toBeNull();
      adapter.run([ask('q2')]);
      await until(() => settled().length === 2, 'second');
      expect(settled()[1].failure?.retryAfterSec).toBeNull();
    });

    it('503 и 413 несут свои коды; тело не JSON — код null', async () => {
      server.respond(
        { status: 503, body: { code: 'ASSISTANT_UNAVAILABLE' } },
        { status: 413, body: { code: 'ASSISTANT_CHAT_TOO_LONG' } },
      );
      adapter.run([ask('a')]);
      await until(() => settled().length === 1, '503');
      adapter.run([ask('b')]);
      await until(() => settled().length === 2, '413');
      expect(settled().map((s) => [s.failure?.status, s.failure?.code])).toEqual([
        [503, 'ASSISTANT_UNAVAILABLE'],
        [413, 'ASSISTANT_CHAT_TOO_LONG'],
      ]);

      server.fetch.mockImplementationOnce(async () => new Response('<html>', { status: 502 }));
      adapter.run([ask('c')]);
      await until(() => settled().length === 3, '502');
      expect(settled()[2].failure).toEqual({ status: 502, code: null, retryAfterSec: null });
    });

    it('сбой сети: ошибка без статуса, failure пуст', async () => {
      server.respond({ network: true });
      adapter.run([ask('q')]);
      await until(() => settled().length === 1, 'settled');
      expect(settled()[0].error).toBeDefined();
      expect(settled()[0].failure).toBeNull();
    });

    it('автоповторов нет: одна ошибка HTTP — один запрос', async () => {
      server.respond({ status: 500 }, { status: 500 }, { status: 500 });
      adapter.run([ask('q')]);
      await until(() => settled().length === 1, 'settled');
      await settle();
      expect(server.calls).toBe(1);
    });
  });

  describe('предохранитель', () => {
    it(`после ${MAX_MODEL_REQUESTS} запросов за ход следующий не уходит, ход кончается ошибкой`, async () => {
      // Модель бесконечно вызывает инструмент.
      for (let i = 0; i < MAX_MODEL_REQUESTS + 2; i++) {
        server.respond((req) => req.toolCall(`t${i}`, 'list_categories', { search: '' }).finish());
      }
      adapter.run([ask('q')]);
      await until(() => settled().length === 1, 'settled');
      expect(server.calls).toBe(MAX_MODEL_REQUESTS);
      expect(settled()[0].error?.message).toContain('Too many');
    });

    it('счётчик начинается заново с каждым ходом', async () => {
      for (let i = 0; i < 6; i++) {
        server.respond((req) => req.toolCall(`a${i}`, 'list_categories', { search: '' }).finish());
      }
      server.respond((req) => req.reply('one'));
      adapter.run([ask('q1')]);
      await until(() => settled().length === 1, 'turn 1');
      expect(server.calls).toBe(7);

      for (let i = 0; i < 6; i++) {
        server.respond((req) => req.toolCall(`b${i}`, 'list_categories', { search: '' }).finish());
      }
      server.respond((req) => req.reply('two'));
      adapter.run([ask('q1'), ask('q2')]);
      await until(() => settled().length === 2, 'turn 2');
      expect(server.calls).toBe(14);
      expect(settled()[1].error).toBeUndefined();
    });
  });

  describe('остановка', () => {
    it('stop() прерывает fetch (signal.aborted) и не оставляет ошибки', async () => {
      server.respond((req) => req.text('Hel'));
      adapter.run([ask('q')]);
      await until(() => lastText() === 'Hel', 'chunk');
      adapter.stop();
      await until(() => settled().length === 1, 'settled');
      expect(server.last.aborted).toBe(true);
      expect(settled()[0].error).toBeUndefined();
    });

    it('после stop() новая история уходит без служебной пометки об отмене', async () => {
      server.respond(
        (req) => req.text('Hel'),
        (req) => req.reply('ok'),
      );
      adapter.run([ask('q1')]);
      await until(() => lastText() === 'Hel', 'chunk');
      adapter.stop();
      await until(() => settled().length === 1, 'stopped');

      adapter.run([ask('q1'), { role: 'assistant', content: 'Hel', toolCalls: [] }, ask('q2')]);
      await until(() => settled().length === 2, 'second');
      expect(server.last.sent).toEqual([
        { role: 'user', content: 'q1' },
        { role: 'assistant', content: 'Hel' },
        { role: 'user', content: 'q2' },
      ]);
      expect(server.last.raw).not.toContain('cancelled');
    });

    it('reset() после stop() даёт чистый чат', async () => {
      server.respond(
        (req) => req.text('Hel'),
        (req) => req.reply('ok'),
      );
      adapter.run([ask('q1')]);
      await until(() => lastText() === 'Hel', 'chunk');
      adapter.reset();
      await until(() => settled().length === 1, 'stopped');

      adapter.run([ask('fresh')]);
      await until(() => settled().length === 2, 'second');
      expect(server.last.sent).toEqual([{ role: 'user', content: 'fresh' }]);
    });

    it('уничтожение адаптера прерывает идущий запрос', async () => {
      server.respond((req) => req.text('Hel'));
      adapter.run([ask('q')]);
      await until(() => lastText() === 'Hel', 'chunk');
      TestBed.resetTestingModule();
      expect(server.last.aborted).toBe(true);
    });
  });
});
