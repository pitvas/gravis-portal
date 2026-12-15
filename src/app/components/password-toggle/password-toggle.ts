import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

// Кнопка показа пароля для поля `mat-form-field` (docs/specs/auth.md, «Поле пароля»).
// Ставится рядом с `input matInput` с атрибутом `matSuffix` и даёт полю `type`:
//   <input matInput [type]="pw.type()" ... />
//   <app-password-toggle matSuffix #pw="appPasswordToggle" label="Show password" />
// Имя кнопки постоянное, состояние читается из `aria-pressed`: «Hide password, pressed»
// читалось бы как противоречие. Каждая кнопка управляет только своим полем.
@Component({
  selector: 'app-password-toggle',
  exportAs: 'appPasswordToggle',
  imports: [MatButtonModule, MatIconModule],
  templateUrl: './password-toggle.html',
  styleUrl: './password-toggle.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasswordToggle {
  // Имя по объекту: «Show password», «Show new password confirmation» и т. д.
  readonly label = input.required<string>();

  // Начальное состояние всегда «скрыт»; после ошибки отправки сохраняется.
  readonly visible = signal(false);
  readonly type = computed(() => (this.visible() ? 'text' : 'password'));

  toggle(event: Event): void {
    // Клик по суффиксу всплывает до контейнера поля, а Material по нему переводит фокус в
    // input. Фокус должен остаться на кнопке (спека: «Фокус после нажатия остаётся на кнопке»).
    event.stopPropagation();
    this.visible.update((v) => !v);
  }
}
