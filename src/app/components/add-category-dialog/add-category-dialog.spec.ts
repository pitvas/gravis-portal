import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { AddCategoryDialog } from './add-category-dialog';

describe('AddCategoryDialog', () => {
  let fixture: ComponentFixture<AddCategoryDialog>;
  let component: AddCategoryDialog;
  let close: ReturnType<typeof vi.fn>;

  const el = () => fixture.nativeElement as HTMLElement;
  const input = () => el().querySelector('input')!;
  const form = () => el().querySelector('form')!;
  const submitButton = () => el().querySelector<HTMLButtonElement>('button[type="submit"]')!;

  function create(data: { name: string } | null = null): void {
    close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: data },
      ],
    });
    fixture = TestBed.createComponent(AddCategoryDialog);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  const type = (value: string) => {
    component.form.controls.name.setValue(value);
    fixture.detectChanges();
  };

  it('поле внутри формы, кнопка — submit с disabledInteractive (aria-disabled, не disabled)', () => {
    create();
    expect(input().closest('form')).toBe(form());
    expect(submitButton().getAttribute('form')).toBe(form().id);
    expect(submitButton().disabled).toBe(false);
    expect(submitButton().getAttribute('aria-disabled')).toBe('true');
    expect(input().getAttribute('autocomplete')).toBe('off');
    expect(input().hasAttribute('placeholder')).toBe(false);
  });

  it('валидное значение: submit (Enter) закрывает диалог со значением', () => {
    create();
    type('Food');
    expect(submitButton().getAttribute('aria-disabled')).not.toBe('true');
    form().dispatchEvent(new Event('submit'));
    expect(close).toHaveBeenCalledWith('Food');
  });

  it('пустое имя: submit не закрывает, помечает поля, фокус на поле, видна ошибка', () => {
    create();
    form().dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(close).not.toHaveBeenCalled();
    expect(component.form.controls.name.touched).toBe(true);
    expect(document.activeElement).toBe(input());
    expect(el().querySelector('mat-error')!.textContent).toContain('Name is required');
  });

  it('только пробелы — невалидно, своё сообщение', () => {
    create();
    type('   ');
    expect(component.form.controls.name.hasError('pattern')).toBe(true);
    form().dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(close).not.toHaveBeenCalled();
    expect(el().querySelector('mat-error')!.textContent).toContain('spaces only');
  });

  it('длина: 100 символов валидно, 101 — нет с сообщением', () => {
    create();
    type('a'.repeat(100));
    expect(component.isValid()).toBe(true);
    type('a'.repeat(101));
    expect(component.isValid()).toBe(false);
    form().dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(close).not.toHaveBeenCalled();
    expect(el().querySelector('mat-error')!.textContent).toContain('Max 100');
  });

  it('счётчик n/100', () => {
    create();
    type('abc');
    const hint = el().querySelector('mat-hint')!;
    expect(hint.querySelector('[aria-hidden="true"]')!.textContent).toBe('3/100');
    expect(hint.querySelector('.sr-only')!.textContent).toBe('3 of 100 characters');
  });

  it('режим правки: заголовок, Save, значение предзаполнено', () => {
    create({ name: 'Old' });
    expect(el().querySelector('h2')!.textContent).toContain('Edit Category');
    expect(submitButton().textContent).toContain('Save');
    expect(input().value).toBe('Old');
  });
});
