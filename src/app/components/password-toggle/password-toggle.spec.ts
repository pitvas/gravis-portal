import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { PasswordToggle } from './password-toggle';

// Хост повторяет рабочую вёрстку: поле, тип которого задаёт кнопка рядом.
@Component({
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, PasswordToggle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <mat-form-field appearance="outline">
      <mat-label>One</mat-label>
      <input matInput name="one" [formControl]="one" [type]="a.type()" />
      <app-password-toggle matSuffix #a="appPasswordToggle" label="Show one" />
    </mat-form-field>
    <mat-form-field appearance="outline">
      <mat-label>Two</mat-label>
      <input matInput name="two" [formControl]="two" [type]="b.type()" />
      <app-password-toggle matSuffix #b="appPasswordToggle" label="Show two" />
    </mat-form-field>
  `,
})
class Host {
  one = new FormControl('secret');
  two = new FormControl('other');
}

describe('PasswordToggle', () => {
  let fixture: ComponentFixture<Host>;
  const buttons = () =>
    [
      ...fixture.nativeElement.querySelectorAll('app-password-toggle button'),
    ] as HTMLButtonElement[];
  const inputs = () => [...fixture.nativeElement.querySelectorAll('input')] as HTMLInputElement[];

  beforeEach(() => {
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
  });

  it('начальное состояние «скрыт»: type=password, aria-pressed=false, иконка visibility_off', () => {
    expect(inputs().map((i) => i.type)).toEqual(['password', 'password']);
    expect(buttons()[0].getAttribute('aria-pressed')).toBe('false');
    expect(buttons()[0].querySelector('mat-icon')?.textContent?.trim()).toBe('visibility_off');
  });

  it('имя из label постоянное, type=button, иконка декоративна', () => {
    expect(buttons().map((b) => b.getAttribute('aria-label'))).toEqual(['Show one', 'Show two']);
    expect(buttons()[0].getAttribute('type')).toBe('button');
    expect(buttons()[0].querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('клик показывает пароль: type=text, aria-pressed=true, иконка visibility, имя прежнее', () => {
    buttons()[0].click();
    fixture.detectChanges();
    expect(inputs()[0].type).toBe('text');
    expect(inputs()[0].value).toBe('secret');
    expect(buttons()[0].getAttribute('aria-pressed')).toBe('true');
    expect(buttons()[0].getAttribute('aria-label')).toBe('Show one');
    expect(buttons()[0].querySelector('mat-icon')?.textContent?.trim()).toBe('visibility');
  });

  it('второй клик снова скрывает; соседнее поле не затронуто', () => {
    buttons()[0].click();
    buttons()[0].click();
    fixture.detectChanges();
    expect(inputs().map((i) => i.type)).toEqual(['password', 'password']);

    buttons()[1].click();
    fixture.detectChanges();
    expect(inputs().map((i) => i.type)).toEqual(['password', 'text']);
  });

  it('фокус остаётся на кнопке', () => {
    buttons()[0].focus();
    buttons()[0].click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(buttons()[0]);
  });
});
