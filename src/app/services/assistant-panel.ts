import { Injectable, signal } from '@angular/core';

// Состояние панели помощника: открыта ли она, есть ли непрочитанное и что сказать скринридеру.
// Лежит отдельно от компонентов и ничего тяжёлого не импортирует: на нём завязаны Header (общий с
// AuthLayout) и MainLayout, а чат живёт в ленивом чанке. Провайдится в MainLayout, а не в корне:
// состояние умирает вместе с layout-ом и не переживает выход и повторный вход.
const NBSP = String.fromCharCode(0xa0);

@Injectable()
export class AssistantPanelState {
  readonly open = signal(false);
  // Метка нового на кнопке шапки: пришёл ответ, пока панель была закрыта.
  readonly unread = signal(false);
  // Текст для постоянного role="status" в MainLayout.
  readonly announcement = signal('');
  // Панель лежит поверх страницы (< 1024 px), а не сдвигает её. Пишет оболочка панели; чату нужно
  // знать режим: ссылка «Open category» поверх закрывает панель, при сдвиге оставляет её открытой.
  readonly overlay = signal(false);

  private announceFlip = false;

  show(): void {
    this.open.set(true);
    this.unread.set(false);
  }

  close(): void {
    this.open.set(false);
  }

  toggle(): void {
    if (this.open()) this.close();
    else this.show();
  }

  // Новое в закрытой панели: ответ закончен, готов черновик, ошибка. Открытая панель его и так показывает.
  markUnread(): void {
    if (!this.open()) this.unread.set(true);
  }

  // Живой регион читает только изменение текста: чтобы повтор той же фразы («Card removed, 9 left»
  // дважды подряд) прозвучал снова, значение каждый раз чуть другое (хвост из неразрывного пробела).
  announce(text: string): void {
    this.announceFlip = !this.announceFlip;
    this.announcement.set(this.announceFlip ? text : text + NBSP);
  }
}
