// Vite отдаёт файл строкой по суффиксу ?raw; @types/node (node:fs) не подключаем.
declare module '*?raw' {
  const content: string;
  export default content;
}
