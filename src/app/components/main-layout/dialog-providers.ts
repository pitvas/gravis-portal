import { Provider } from '@angular/core';
import { MAT_DIALOG_DEFAULT_OPTIONS, MatDialog, MatDialogConfig } from '@angular/material/dialog';

// Material 22 по умолчанию ariaModal=false: скринридер читает страницу под диалогом.
// MatDialog мержит `{...defaultOptions, ...config}` — частичный объект потерял бы
// остальные дефолты (hasBackdrop, autoFocus...), поэтому берём полный конфиг.
export const dialogDefaultOptions: MatDialogConfig = { ...new MatDialogConfig(), ariaModal: true };

// Провайдеры лежат на ленивом MainLayout, а не в app.config.ts: импорт
// @angular/material/dialog в app.config тянет весь диалог в initial-чанк
// (+113 kB, 331 -> 444 kB). MatDialog — providedIn: 'root' и читает опции из корня,
// поэтому его нужно перепровайдить рядом с токеном: диалоги открываются только
// страницами внутри MainLayout.
export const DIALOG_PROVIDERS: Provider[] = [
  MatDialog,
  { provide: MAT_DIALOG_DEFAULT_OPTIONS, useValue: dialogDefaultOptions },
];
