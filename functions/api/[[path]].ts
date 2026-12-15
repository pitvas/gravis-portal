// Cloudflare Pages Function: same-origin прокси /api/* -> API (env API_ORIGIN).
// Для браузера портал и API — один origin, поэтому refresh-cookie first-party.
// Спека: docs/specs/api-proxy.md. Тесты — tests/functions/ (не здесь: Cloudflare
// делает маршрут из любого .ts-файла в functions/).

// Минимум из контекста Pages: пакет @cloudflare/workers-types не подключаем.
interface Env {
  API_ORIGIN?: string;
  PROXY_SECRET?: string;
}

interface Context {
  request: Request;
  env: Env;
}

// Заголовки, которым API доверяет, ставит только эта функция: присланные клиентом
// стираем, иначе их можно подделать (секрет, IP для лимитов). Host — чтобы запрос
// ушёл на хост API, а не на домен портала.
const STRIP_REQUEST_HEADERS = ['x-proxy-secret', 'x-client-ip', 'x-forwarded-for', 'host'];

function jsonError(status: number, error: string): Response {
  return Response.json({ error }, { status, headers: { 'cache-control': 'no-store' } });
}

// Только https: опечатка в env с http:// отправила бы секрет и пароли открытым текстом.
// http допускаем лишь для локальной проверки (localhost, 127.0.0.1). Путь/query из env
// отбрасываем, остаётся origin.
function parseOrigin(raw: string | undefined): URL | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    const allowed = url.protocol === 'https:' || (url.protocol === 'http:' && isLocal);
    return allowed ? new URL(url.origin) : null;
  } catch {
    return null;
  }
}

// Ответ 5xx не от приложения: пустой 502 от Caddy, HTML-страницы 52x от Cloudflare.
// JSON-ошибки самого API (в том числе 502/503) проходят как есть.
function isGatewayFailure(res: Response): boolean {
  return res.status >= 502 && !/json/i.test(res.headers.get('content-type') ?? '');
}

export const onRequest = async ({ request, env }: Context): Promise<Response> => {
  const origin = parseOrigin(env.API_ORIGIN);
  if (!origin || !env.PROXY_SECRET) {
    return jsonError(503, 'API proxy is not configured');
  }

  const incoming = new URL(request.url);
  // Маршрут Pages и так /api/*; проверка нужна, чтобы путь точно начинался с /api
  // и склейка с origin не могла дать другой хост.
  if (incoming.pathname !== '/api' && !incoming.pathname.startsWith('/api/')) {
    return jsonError(404, 'Not found');
  }
  // Путь и query берём как есть (уже сериализованные), без перекодирования. Начало
  // строки — origin, после него всегда идёт «/api…», поэтому хост не меняется.
  const target = `${origin.origin}${incoming.pathname}${incoming.search}`;

  const headers = new Headers(request.headers);
  for (const name of STRIP_REQUEST_HEADERS) headers.delete(name);
  headers.set('x-proxy-secret', env.PROXY_SECRET);
  const clientIp = request.headers.get('cf-connecting-ip');
  if (clientIp) headers.set('x-client-ip', clientIp);

  // Тела JSON маленькие, буферизуем; у GET/HEAD тела нет.
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  const body = hasBody ? await request.arrayBuffer() : undefined;

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body: body && body.byteLength > 0 ? body : undefined,
      redirect: 'manual',
    });
  } catch {
    return jsonError(502, 'API is unavailable');
  }

  if (isGatewayFailure(upstream)) return jsonError(502, 'API is unavailable');
  return upstream;
};
