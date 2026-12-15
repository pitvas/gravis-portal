import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

// Шагов во флоу регистрации и сброса всегда три; от этого числа зависит и текст «Step N of 3»,
// и количество «краёв колоды» под карточкой.
export const AUTH_STEPS_TOTAL = 3;

let nextId = 0;

// Общая карточка шага /auth/*: заголовок, подзаголовок, «Back» и номер шага. Вместо mat-card:
// его безслойные стили перебивали Tailwind-утилиты, а раскладка карточки здесь своя.
@Component({
  selector: 'app-auth-card',
  imports: [MatButtonModule, MatIconModule],
  templateUrl: './auth-card.html',
  styleUrl: './auth-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Резерв под края на хосте, а не на .deck: иначе он складывается с bottom: -10px краёв.
  host: { '[style.padding-bottom.px]': 'edges().length * 10' },
})
export class AuthCard {
  readonly title = input.required<string>();
  // Без шага (логин) нет ни «Back», ни номера, ни краёв колоды.
  readonly step = input<1 | 2 | 3>();
  // Идёт запрос: «Back» гасим, чтобы нельзя было уйти посреди отправки.
  readonly busy = input(false);
  readonly back = output<void>();

  readonly total = AUTH_STEPS_TOTAL;
  readonly stepId = `auth-card-step-${nextId++}`;

  // disabledInteractive оставляет кнопку кликабельной (ради фокуса), поэтому гасим событие сами.
  onBack(): void {
    if (!this.busy()) this.back.emit();
  }

  // Края колоды — «ещё столько шагов впереди»: на шаге 1 их два, на шаге 3 нет.
  readonly edges = computed(() => {
    const step = this.step();
    return step === undefined ? [] : Array.from({ length: AUTH_STEPS_TOTAL - step });
  });
}
