import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthCard } from './auth-card';

@Component({
  imports: [AuthCard],
  template: `
    <app-auth-card [title]="title" [step]="step()" [busy]="busy()" (back)="backs = backs + 1">
      <span subtitle>Sub <b>text</b></span>
      <input name="inner" />
    </app-auth-card>
  `,
})
class Host {
  title = 'Verify your email';
  readonly step = signal<1 | 2 | 3 | undefined>(2);
  readonly busy = signal(false);
  backs = 0;
}

describe('AuthCard', () => {
  let fixture: ComponentFixture<Host>;
  const root = (): HTMLElement => fixture.nativeElement;
  const h1 = () => root().querySelector('h1') as HTMLElement;
  const back = () => root().querySelector('button') as HTMLButtonElement;
  const edges = () => root().querySelectorAll('.edge');

  beforeEach(() => {
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
  });

  it('h1 с tabindex=-1 (цель программного фокуса), подзаголовок и форма проецируются', () => {
    expect(h1().textContent?.trim()).toBe('Verify your email');
    expect(h1().getAttribute('tabindex')).toBe('-1');
    expect(root().querySelector('.subtitle b')?.textContent).toBe('text');
    expect(root().querySelector('input[name="inner"]')).toBeTruthy();
  });

  it('«Step N of 3» и aria-describedby h1 на этот текст', () => {
    const step = root().querySelector('.step') as HTMLElement;
    expect(step.textContent?.trim()).toBe('Step 2 of 3');
    expect(step.id).toBeTruthy();
    expect(h1().getAttribute('aria-describedby')).toBe(step.id);
  });

  it('«Back»: type=button, иконка скрыта от скринридера, событие back по клику', () => {
    expect(back().getAttribute('type')).toBe('button');
    expect(back().textContent).toContain('Back');
    expect(back().querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');
    back().click();
    expect(fixture.componentInstance.backs).toBe(1);
  });

  it('busy: «Back» aria-disabled и не стреляет (disabledInteractive, фокус не теряется)', () => {
    fixture.componentInstance.busy.set(true);
    fixture.detectChanges();
    expect(back().getAttribute('aria-disabled')).toBe('true');
    expect(back().disabled).toBe(false);
    back().click();
    expect(fixture.componentInstance.backs).toBe(0);
  });

  it.each([
    [1, 2],
    [2, 1],
    [3, 0],
  ] as const)('шаг %i: краёв колоды %i, все aria-hidden', (step, count) => {
    fixture.componentInstance.step.set(step);
    fixture.detectChanges();
    expect(edges()).toHaveLength(count);
    edges().forEach((e) => expect(e.getAttribute('aria-hidden')).toBe('true'));
    expect(root().querySelector('.step')?.textContent?.trim()).toBe(`Step ${step} of 3`);
  });

  it('под дальний край зарезервировано место снизу', () => {
    fixture.componentInstance.step.set(1);
    fixture.detectChanges();
    expect((root().querySelector('app-auth-card') as HTMLElement).style.paddingBottom).toBe('20px');
  });

  it('без шага: ни «Back», ни номера, ни краёв, ни aria-describedby', () => {
    fixture.componentInstance.step.set(undefined);
    fixture.detectChanges();
    expect(root().querySelector('button')).toBeNull();
    expect(root().querySelector('.step')).toBeNull();
    expect(edges()).toHaveLength(0);
    expect(h1().hasAttribute('aria-describedby')).toBe(false);
  });
});
