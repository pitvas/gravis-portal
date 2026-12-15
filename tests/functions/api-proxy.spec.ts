import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequest } from '../../functions/api/[[path]]';

const ORIGIN = 'https://api.example.com';
const SECRET = 'test-secret-value-123';
const ENV = { API_ORIGIN: ORIGIN, PROXY_SECRET: SECRET };
const PORTAL = 'https://portal.example.pages.dev';

interface Env {
  API_ORIGIN?: string;
  PROXY_SECRET?: string;
}

describe('Pages Function /api/*', () => {
  const fetchMock = vi.fn<(input: string, init: RequestInit) => Promise<Response>>();

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(Response.json({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const run = (path: string, init: RequestInit = {}, env: Env = ENV) =>
    onRequest({ request: new Request(`${PORTAL}${path}`, init), env });

  // Что функция отправила в API.
  const sent = () => {
    const [url, init] = fetchMock.mock.calls[0];
    return { url: String(url), init, headers: new Headers(init.headers) };
  };

  describe('передача запроса', () => {
    it('метод, путь, query и тело доходят без изменений', async () => {
      const body = JSON.stringify({ email: 'a@b.co', password: 'p' });
      await run('/api/auth/login?x=1&y=a%2Fb&z=%D0%B0', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      });

      const { url, init, headers } = sent();
      expect(url).toBe(`${ORIGIN}/api/auth/login?x=1&y=a%2Fb&z=%D0%B0`);
      expect(init.method).toBe('POST');
      expect(new TextDecoder().decode(init.body as ArrayBuffer)).toBe(body);
      expect(headers.get('content-type')).toBe('application/json');
    });

    it('PUT и DELETE передаются как есть', async () => {
      await run('/api/cards/1', { method: 'PUT', body: '{"a":1}' });
      await run('/api/cards/1', { method: 'DELETE' });
      expect(fetchMock.mock.calls.map(([, i]) => i.method)).toEqual(['PUT', 'DELETE']);
    });

    it('GET и HEAD уходят без тела', async () => {
      await run('/api/categories');
      await run('/api/categories', { method: 'HEAD' });
      for (const [, init] of fetchMock.mock.calls) {
        expect(init.body ?? null).toBeNull();
      }
    });

    it('Authorization и Cookie клиента передаются', async () => {
      await run('/api/categories', { headers: { authorization: 'Bearer t', cookie: 'a=b' } });
      const { headers } = sent();
      expect(headers.get('authorization')).toBe('Bearer t');
      expect(headers.get('cookie')).toBe('a=b');
    });

    it('Host клиента не пересылается', async () => {
      await run('/api/categories', { headers: { host: 'evil.example' } });
      expect(sent().headers.has('host')).toBe(false);
    });

    it('API_ORIGIN с хвостовым слэшем даёт тот же адрес', async () => {
      await run('/api/categories?a=1', {}, { ...ENV, API_ORIGIN: `${ORIGIN}/` });
      expect(sent().url).toBe(`${ORIGIN}/api/categories?a=1`);
    });

    it('/api без хвоста тоже проксируется', async () => {
      await run('/api');
      expect(sent().url).toBe(`${ORIGIN}/api`);
    });
  });

  describe('ответ', () => {
    it('статус и тело ошибки API доходят до клиента', async () => {
      fetchMock.mockResolvedValue(Response.json({ error: 'Invalid credentials' }, { status: 401 }));
      const res = await run('/api/auth/login', { method: 'POST', body: '{}' });
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'Invalid credentials' });
    });

    it.each([400, 404, 429, 500, 502, 503, 504])(
      'JSON-ошибка %i проходит как есть',
      async (status) => {
        fetchMock.mockResolvedValue(Response.json({ error: 'from api', code: 'X' }, { status }));
        const res = await run('/api/cards');
        expect(res.status).toBe(status);
        expect(await res.json()).toEqual({ error: 'from api', code: 'X' });
      },
    );

    it('несколько Set-Cookie не склеиваются', async () => {
      const upstream = new Headers({ 'content-type': 'application/json' });
      upstream.append(
        'Set-Cookie',
        '__Host-refreshToken=abc; Path=/; HttpOnly; Secure; SameSite=Lax',
      );
      upstream.append('Set-Cookie', 'other=1; Path=/; Max-Age=60');
      fetchMock.mockResolvedValue(new Response('{}', { headers: upstream }));

      const res = await run('/api/auth/refresh', { method: 'POST' });

      expect(res.headers.getSetCookie()).toEqual([
        '__Host-refreshToken=abc; Path=/; HttpOnly; Secure; SameSite=Lax',
        'other=1; Path=/; Max-Age=60',
      ]);
    });

    it('204 без тела проходит', async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
      const res = await run('/api/auth/logout', { method: 'POST' });
      expect(res.status).toBe(204);
    });
  });

  describe('заголовки доверия', () => {
    it('подделанные клиентом X-Proxy-Secret, X-Client-IP, X-Forwarded-For удаляются', async () => {
      await run('/api/categories', {
        headers: {
          'x-proxy-secret': 'forged',
          'x-client-ip': '6.6.6.6',
          'x-forwarded-for': '6.6.6.6, 7.7.7.7',
          'cf-connecting-ip': '203.0.113.9',
        },
      });
      const { headers } = sent();
      expect(headers.get('x-proxy-secret')).toBe(SECRET);
      expect(headers.get('x-client-ip')).toBe('203.0.113.9');
      expect(headers.has('x-forwarded-for')).toBe(false);
    });

    it('регистр имён подделки не важен', async () => {
      await run('/api/categories', {
        headers: { 'X-PROXY-SECRET': 'forged', 'X-Forwarded-For': '1.1.1.1' },
      });
      const { headers } = sent();
      expect(headers.get('x-proxy-secret')).toBe(SECRET);
      expect(headers.has('x-forwarded-for')).toBe(false);
    });

    it('без CF-Connecting-IP X-Client-IP не ставится, даже если его прислал клиент', async () => {
      await run('/api/categories', { headers: { 'x-client-ip': '6.6.6.6' } });
      expect(sent().headers.has('x-client-ip')).toBe(false);
    });
  });

  describe('конфигурация и сбои', () => {
    it.each([
      ['нет API_ORIGIN', { PROXY_SECRET: SECRET }],
      ['нет PROXY_SECRET', { API_ORIGIN: ORIGIN }],
      ['пустые значения', { API_ORIGIN: '', PROXY_SECRET: '' }],
      ['API_ORIGIN не URL', { API_ORIGIN: 'not a url', PROXY_SECRET: SECRET }],
      ['API_ORIGIN не http(s)', { API_ORIGIN: 'ftp://api.example.com', PROXY_SECRET: SECRET }],
      [
        'API_ORIGIN по http (секрет ушёл бы открытым текстом)',
        { API_ORIGIN: 'http://api.example.com', PROXY_SECRET: SECRET },
      ],
      [
        'API_ORIGIN http://localhost.evil.com',
        { API_ORIGIN: 'http://localhost.evil.com', PROXY_SECRET: SECRET },
      ],
    ])('%s -> 503 { error }, API не вызывается', async (_name, env) => {
      const res = await run('/api/categories', {}, env);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: 'API proxy is not configured' });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each(['http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost'])(
      'http допустим только для локальной проверки: %s',
      async (apiOrigin) => {
        await run('/api/categories', {}, { ...ENV, API_ORIGIN: apiOrigin });
        expect(sent().url).toBe(`${apiOrigin}/api/categories`);
      },
    );

    it('исключение fetch -> 502 { error }', async () => {
      fetchMock.mockRejectedValue(new TypeError('Network connection lost'));
      const res = await run('/api/categories');
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({ error: 'API is unavailable' });
    });

    it('пустой 502 (Caddy) -> 502 { error }', async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 502 }));
      const res = await run('/api/categories');
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({ error: 'API is unavailable' });
    });

    it.each([502, 503, 504, 520, 521, 522, 523, 524, 525, 530])(
      '%i с HTML (Cloudflare) -> 502 { error }',
      async (status) => {
        fetchMock.mockResolvedValue(
          new Response('<html>error code: 522</html>', {
            status,
            headers: { 'content-type': 'text/html; charset=UTF-8' },
          }),
        );
        const res = await run('/api/categories');
        expect(res.status).toBe(502);
        expect(await res.json()).toEqual({ error: 'API is unavailable' });
      },
    );

    it('500 с HTML статус не меняет (ошибка самого приложения)', async () => {
      fetchMock.mockResolvedValue(
        new Response('boom', { status: 500, headers: { 'content-type': 'text/html' } }),
      );
      expect((await run('/api/categories')).status).toBe(500);
    });

    it('секрет не попадает ни в ответы об ошибках, ни в консоль', async () => {
      const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map((m) =>
        vi.spyOn(console, m).mockImplementation(() => undefined),
      );
      const responses: Response[] = [];

      fetchMock.mockRejectedValueOnce(new Error(`boom ${SECRET}`));
      responses.push(await run('/api/categories'));
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 502 }));
      responses.push(await run('/api/categories'));
      responses.push(await run('/api/categories', {}, { API_ORIGIN: ORIGIN }));
      responses.push(await run('/api/categories'));

      for (const res of responses) {
        expect(await res.clone().text()).not.toContain(SECRET);
        expect([...res.headers.values()].join('\n')).not.toContain(SECRET);
      }
      for (const spy of spies) {
        expect(JSON.stringify(spy.mock.calls)).not.toContain(SECRET);
      }
    });
  });

  describe('редиректы', () => {
    it('Function не идёт по редиректу (redirect: manual), 3xx проходит как есть', async () => {
      fetchMock.mockResolvedValue(
        new Response(null, { status: 302, headers: { location: '/api/other' } }),
      );
      const res = await run('/api/categories');

      expect(sent().init.redirect).toBe('manual');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe('/api/other');
    });
  });

  describe('адрес назначения', () => {
    const NASTY = [
      '/api//evil.com',
      '/api//evil.com/x?y=1',
      '/api///evil.com',
      '/api/\\evil.com',
      '/api/\\\\evil.com',
      '/api/@evil.com',
      '/api/%40evil.com',
      '/api/?@evil.com',
      '/api/..%2f..%2fevil.com',
      '/api/%2f%2fevil.com',
      '/api/;@evil.com',
      '/api/.evil.com',
    ];

    it.each(NASTY)('%s остаётся на хосте API', async (path) => {
      await run(path);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const u = new URL(sent().url);
      expect(u.origin).toBe(ORIGIN);
      expect(u.username).toBe('');
      expect(u.pathname.startsWith('/api')).toBe(true);
    });

    it('/api//evil.com передаётся как путь, без перекодирования', async () => {
      await run('/api//evil.com');
      expect(sent().url).toBe(`${ORIGIN}/api//evil.com`);
    });

    it.each(['/', '/apix', '/api.evil.com', '/api/../admin', '/other/api/x', '/%61pi/x'])(
      'путь вне /api (%s) -> 404 { error }, API не вызывается',
      async (path) => {
        const res = await run(path);
        expect(res.status).toBe(404);
        expect(await res.json()).toEqual({ error: 'Not found' });
        expect(fetchMock).not.toHaveBeenCalled();
      },
    );
  });
});
