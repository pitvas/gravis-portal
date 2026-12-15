import { describe, expect, it } from 'vitest';
import routesJson from '../../public/_routes.json?raw';
import headersText from '../../public/_headers?raw';
import spec from '../../docs/specs/api-proxy.md?raw';

// Конфиги Cloudflare Pages лежат в public/ и копируются в сборку как есть.
// Читаем файлы напрямую (?raw): в сборке их никто не проверяет, а опечатка в _headers
// молча оставит портал без CSP, в _routes.json — потратит квоту Functions на статику.
function parseHeaders(text: string): { rules: string[]; byName: Map<string, string> } {
  const rules: string[] = [];
  const byName = new Map<string, string>();
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    if (!/^\s/.test(line)) {
      rules.push(line.trim());
      continue;
    }
    const i = line.indexOf(':');
    byName.set(line.slice(0, i).trim(), line.slice(i + 1).trim());
  }
  return { rules, byName };
}

describe('public/_routes.json', () => {
  it('Function включена только для /api/*', () => {
    expect(JSON.parse(routesJson)).toEqual({
      version: 1,
      include: ['/api/*'],
      exclude: [],
    });
  });
});

describe('public/_headers', () => {
  const { rules, byName } = parseHeaders(headersText);

  it('один блок для всех путей', () => {
    expect(rules).toEqual(['/*']);
  });

  it('заголовки совпадают с таблицей спеки', () => {
    expect(Object.fromEntries(byName)).toEqual({
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
      'Strict-Transport-Security': 'max-age=31536000',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
  });

  it('CSP совпадает со значением в docs/specs/api-proxy.md', () => {
    const row = spec.split('\n').find((l: string) => l.startsWith('| `Content-Security-Policy`'));
    const csp = row?.match(/\|\s*`([^`]+)`\s*\|\s*$/)?.[1];
    expect(csp).toBeDefined();
    expect(byName.get('Content-Security-Policy')).toBe(csp);
  });

  it('script-src без unsafe-inline и unsafe-eval', () => {
    const csp = byName.get('Content-Security-Policy') ?? '';
    const scriptSrc = csp.split(';').find((d) => d.trim().startsWith('script-src')) ?? '';
    expect(scriptSrc.trim()).toBe("script-src 'self'");
  });
});
