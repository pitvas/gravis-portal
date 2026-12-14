// Базовая (dev) конфигурация. В prod-сборке подменяется на environment.prod.ts
// через fileReplacements в angular.json (configurations.production).
//
// apiBaseUrl — origin API БЕЗ хвоста /api и без слэша на конце; конкретные пути
// (/api/auth, /api/categories, /api/cards) дописывают сами сервисы.
export const environment = {
  production: false,
  apiBaseUrl: 'http://localhost:3000',
};
