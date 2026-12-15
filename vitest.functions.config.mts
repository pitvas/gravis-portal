import { defineConfig } from 'vitest/config';

// Тесты Pages Function гоняются отдельно от портала (там jsdom и Angular builder):
// это чистая логика над Request/Response, ей нужен только node. Лежат они в tests/,
// а не в functions/: Cloudflare делает маршрут из любого .ts-файла в functions/.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/functions/**/*.spec.ts'],
  },
});
