import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Card } from '../../services/cards';
import { AddCardDialog } from './add-card-dialog';

describe('AddCardDialog', () => {
  let fixture: ComponentFixture<AddCardDialog>;
  let component: AddCardDialog;
  let close: ReturnType<typeof vi.fn>;

  const el = () => fixture.nativeElement as HTMLElement;
  const form = () => el().querySelector('form')!;
  const submitButton = () => el().querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const submit = () => {
    form().dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  };
  const fill = (v: Partial<Card>) => {
    component.form.patchValue(v);
    fixture.detectChanges();
  };

  function create(data: Card | null = null): void {
    close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: data },
      ],
    });
    fixture = TestBed.createComponent(AddCardDialog);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('поля в форме, submit с disabledInteractive, без placeholder, autocomplete=off', () => {
    create();
    expect(el().querySelectorAll('form input, form textarea')).toHaveLength(3);
    expect(submitButton().getAttribute('form')).toBe(form().id);
    expect(submitButton().disabled).toBe(false);
    expect(submitButton().getAttribute('aria-disabled')).toBe('true');
    el()
      .querySelectorAll('input, textarea')
      .forEach((f) => {
        expect(f.hasAttribute('placeholder')).toBe(false);
        expect(f.getAttribute('autocomplete')).toBe('off');
      });
  });

  it('валидная форма: submit закрывает диалог со значением (notes необязательно)', () => {
    create();
    fill({ title: 'T', definition: 'D' });
    submit();
    expect(close).toHaveBeenCalledWith({ title: 'T', definition: 'D', notes: '' });
  });

  it('невалидная форма: не закрывает, помечает поля, фокус на первом невалидном, ошибки видны', () => {
    create();
    fill({ title: 'T' });
    submit();
    expect(close).not.toHaveBeenCalled();
    expect(component.form.controls.definition.touched).toBe(true);
    expect(document.activeElement).toBe(el().querySelector('textarea'));
    expect(el().querySelector('mat-error')!.textContent).toContain('Definition is required');
  });

  it('title и definition из пробелов невалидны', () => {
    create();
    fill({ title: '  ', definition: '\n ' });
    expect(component.form.controls.title.hasError('pattern')).toBe(true);
    expect(component.form.controls.definition.hasError('pattern')).toBe(true);
    submit();
    expect(close).not.toHaveBeenCalled();
    expect(el().querySelector('mat-error')!.textContent).toContain('spaces only');
  });

  it.each([
    ['title', 100],
    ['definition', 500],
    ['notes', 500],
  ] as const)('%s: граница %i символов', (field, max) => {
    create();
    fill({ title: 'T', definition: 'D', [field]: 'a'.repeat(max) });
    expect(component.isValid()).toBe(true);
    fill({ [field]: 'a'.repeat(max + 1) });
    expect(component.isValid()).toBe(false);
    expect(component.form.controls[field].hasError('maxlength')).toBe(true);
  });

  it('счётчики n/100, n/500, n/500', () => {
    create();
    fill({ title: 'abc', definition: 'de', notes: 'f' });
    const hints = Array.from(el().querySelectorAll('mat-hint'));
    expect(hints.map((h) => h.querySelector('[aria-hidden="true"]')!.textContent)).toEqual([
      '3/100',
      '2/500',
      '1/500',
    ]);
    expect(hints.map((h) => h.querySelector('.sr-only')!.textContent)).toEqual([
      '3 of 100 characters',
      '2 of 500 characters',
      '1 of 500 characters',
    ]);
  });

  it('режим правки: Save, поля предзаполнены', () => {
    create({ title: 'T', definition: 'D', notes: 'N' });
    expect(el().querySelector('h2')!.textContent).toContain('Edit Card');
    expect(submitButton().textContent).toContain('Save');
    submit();
    expect(close).toHaveBeenCalledWith({ title: 'T', definition: 'D', notes: 'N' });
  });
});
