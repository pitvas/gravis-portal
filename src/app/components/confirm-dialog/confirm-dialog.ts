import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogConfig, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';

export interface ConfirmDialogData {
  title: string;
  message: string;
  // Подпись кнопки согласия; без неё — «Delete».
  confirmLabel?: string;
  // false — обычное (не красное) действие, например «New chat»; без поля кнопка красная.
  destructive?: boolean;
}

export const CONFIRM_MESSAGE_ID = 'confirm-dialog-message';

// Конфиг общий для всех мест, где что-то удаляют: alertdialog + связь с текстом
// сообщения должны задаваться при открытии (контейнер диалога создаёт MatDialog),
// и забыть их в одном из вызовов — значит получить немой диалог для скринридера.
export function confirmDialogConfig(data: ConfirmDialogData): MatDialogConfig<ConfirmDialogData> {
  return {
    width: '90vw',
    maxWidth: '400px',
    role: 'alertdialog',
    ariaDescribedBy: CONFIRM_MESSAGE_ID,
    data,
  };
}

@Component({
  selector: 'app-confirm-dialog',
  imports: [MatDialogModule, MatButtonModule],
  templateUrl: './confirm-dialog.html',
  styleUrl: './confirm-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmDialog {
  readonly data = inject<ConfirmDialogData>(MAT_DIALOG_DATA);
  readonly messageId = CONFIRM_MESSAGE_ID;
}
