import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

const SUCCESS_DURATION_MS = 5000;
const CLOSE_LABEL = 'Close';

// Единая точка уведомлений. Успех исчезает сам (5 с — время прочитать), а ошибка
// остаётся, пока пользователь не закроет её: сообщение, которое пропадает по таймеру,
// нарушает WCAG 2.2.1 (не успел прочитать — не узнал, что запись не удалась).
@Injectable({ providedIn: 'root' })
export class NotifyService {
  private readonly snackBar = inject(MatSnackBar);

  success(message: string): void {
    this.snackBar.open(message, CLOSE_LABEL, { duration: SUCCESS_DURATION_MS });
  }

  error(message: string): void {
    // assertive: ошибка должна прервать скринридер, а не ждать своей очереди.
    this.snackBar.open(message, CLOSE_LABEL, { politeness: 'assertive' });
  }
}
