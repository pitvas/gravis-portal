// Prod-конфигурация (подставляется при `ng build`, см. fileReplacements в angular.json).
//
// apiBaseUrl пустой: портал ходит на тот же origin, а /api/* на нём проксирует
// Cloudflare Pages Function (functions/api/[[path]].ts) в API из env API_ORIGIN.
export const environment = {
  production: true,
  apiBaseUrl: '',
};
