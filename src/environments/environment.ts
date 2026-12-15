// Базовая (dev) конфигурация. В prod-сборке подменяется на environment.prod.ts
// через fileReplacements в angular.json (configurations.production).
//
// apiBaseUrl пустой: запросы относительные (/api/...), same-origin. В dev их
// проксирует dev-server (proxy.conf.json), в prod — Pages Function
// (functions/api/[[path]].ts). Сервисы дописывают сами пути (/api/auth, /api/cards …).
export const environment = {
  production: false,
  apiBaseUrl: '',
};
