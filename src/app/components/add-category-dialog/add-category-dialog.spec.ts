import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { AddCategoryDialog, AddCategoryDialogData } from './add-category-dialog';

describe('AddCategoryDialog', () => {
  let fixture: ComponentFixture<AddCategoryDialog>;
  let component: AddCategoryDialog;
  let close: ReturnType<typeof vi.fn>;
  let save: ReturnType<typeof vi.fn<AddCategoryDialogData['save']>>;
  let request: Subject<unknown>;
  let dialogRef: { close: ReturnType<typeof vi.fn>; disableClose: boolean };

  const el = () => fixture.nativeElement as HTMLElement;
  const input = () => el().querySelector('input')!;
  const form = () => el().querySelector('form')!;
  const submitButton = () => el().querySelector<HTMLButtonElement>('button[type="submit"]')!;

  function create(name?: string): void {
    close = vi.fn();
    request = new Subject<unknown>();
    save = vi.fn<AddCategoryDialogData['save']>(() => request);
    dialogRef = { close, disableClose: false };
    const data: AddCategoryDialogData = { name, save };
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialogRef, useValue: dialogRef },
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

  it('валидное значение: submit вызывает save, закрытие — только после успеха', () => {
    create();
    type('Food');
    expect(submitButton().getAttribute('aria-disabled')).not.toBe('true');
    form().dispatchEvent(new Event('submit'));
    expect(save).toHaveBeenCalledWith('Food');
    expect(close).not.toHaveBeenCalled();
    request.next({});
    expect(close).toHaveBeenCalledWith('Food');
  });

  it('пустое имя: submit не закрывает, помечает поля, фокус на поле, видна ошибка', () => {
    create();
    form().dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(save).not.toHaveBeenCalled();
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
    create('Old');
    expect(el().querySelector('h2')!.textContent).toContain('Edit Category');
    expect(submitButton().textContent).toContain('Save');
    expect(input().value).toBe('Old');
  });

  describe('сохранение', () => {
    const submit = () => {
      form().dispatchEvent(new Event('submit'));
      fixture.detectChanges();
    };
    const cancelButton = () => el().querySelector<HTMLButtonElement>('button[mat-dialog-close]')!;
    const alert = () => el().querySelector('[role="alert"]')!;
    const content = () => el().querySelector('mat-dialog-content')!;
    const live = () => el().querySelector('[role="status"]')!;

    it('во время запроса: оверлей со спиннером, блокировки, статус', () => {
      create();
      expect(el().querySelector('.dialog-saving-overlay')).toBeNull();
      expect(live().textContent!.trim()).toBe('');
      type('Food');
      input().focus();
      submit();

      const overlay = el().querySelector('.dialog-saving-overlay')!;
      expect(overlay.querySelector('mat-progress-spinner')!.getAttribute('aria-hidden')).toBe(
        'true',
      );
      expect(dialogRef.disableClose).toBe(true);
      expect(cancelButton().disabled).toBe(true);
      expect(input().readOnly).toBe(true);
      expect(live().textContent!.trim()).toBe('Saving…');
      expect(submitButton().textContent).toContain('Add');
      // Фокус остаётся в поле, а не улетает в body.
      expect(document.activeElement).toBe(input());
    });

    it('повторный submit во время запроса не вызывает save второй раз', () => {
      create();
      type('Food');
      submit();
      submit();
      expect(save).toHaveBeenCalledTimes(1);
    });

    it('ошибка: диалог открыт, текст в role=alert, значение сохранено, блокировки сняты', () => {
      create();
      type('Food');
      input().focus();
      submit();
      request.error(new Error('500'));
      fixture.detectChanges();

      expect(close).not.toHaveBeenCalled();
      expect(alert().textContent!.trim()).toBe('Failed to add category. Please try again.');
      expect(input().value).toBe('Food');
      expect(dialogRef.disableClose).toBe(false);
      expect(component.isSaving()).toBe(false);
      expect(el().querySelector('.dialog-saving-overlay')).toBeNull();
      expect(cancelButton().disabled).toBe(false);
      expect(input().readOnly).toBe(false);
      expect(live().textContent!.trim()).toBe('');
      expect(document.activeElement).toBe(input());
    });

    it('алерт вне прокручиваемого content', () => {
      create();
      expect(alert()).not.toBeNull();
      expect(content().contains(alert())).toBe(false);
    });

    it('режим правки: текст ошибки про update', () => {
      create('Old');
      submit();
      request.error(new Error('500'));
      fixture.detectChanges();
      expect(alert().textContent!.trim()).toBe('Failed to update category. Please try again.');
    });

    it('DEMO_FULL: свой текст в той же области, диалог открыт, ввод цел, «Add» снова доступна', () => {
      create();
      type('Food');
      submitButton().focus();
      submit();
      request.error({ status: 403, error: { code: 'DEMO_FULL' } });
      fixture.detectChanges();

      expect(close).not.toHaveBeenCalled();
      expect(alert().textContent!.trim()).toBe('This demo is full. Create an account to add more.');
      expect(input().value).toBe('Food');
      expect(submitButton().getAttribute('aria-disabled')).not.toBe('true');
      expect(document.activeElement).toBe(submitButton());
      expect(cancelButton().disabled).toBe(false);

      type('Foods');
      expect(alert().textContent!.trim()).toBe('');
    });

    it('другая ошибка 403 — обычный текст', () => {
      create();
      type('Food');
      submit();
      request.error({ status: 403, error: { code: 'OTHER' } });
      fixture.detectChanges();
      expect(alert().textContent!.trim()).toBe('Failed to add category. Please try again.');
    });

    it('изменение поля очищает ошибку; новая отправка тоже', () => {
      create();
      type('Food');
      submit();
      request.error(new Error('500'));
      fixture.detectChanges();
      type('Foods');
      expect(alert().textContent!.trim()).toBe('');

      request = new Subject<unknown>();
      submit();
      request.error(new Error('500'));
      fixture.detectChanges();
      expect(alert().textContent!.trim()).not.toBe('');
      request = new Subject<unknown>();
      submit();
      expect(alert().textContent!.trim()).toBe('');
    });

    it('после ошибки повторный submit шлёт новый запрос и закрывает диалог при успехе', () => {
      create();
      type('Food');
      submit();
      request.error(new Error('500'));
      request = new Subject<unknown>();
      submit();
      expect(save).toHaveBeenCalledTimes(2);
      request.next({});
      expect(close).toHaveBeenCalledWith('Food');
    });

    it('запись не отменяется закрытием диалога: подписка на запрос жива после destroy', () => {
      create();
      type('Food');
      submit();
      fixture.destroy();
      expect(request.observed).toBe(true);
    });

    it('закрытый диалог не принимает новых отправок', () => {
      create();
      type('Food');
      fixture.destroy();
      component.onSubmit();
      expect(save).not.toHaveBeenCalled();
    });

    it('ответ после уничтожения диалога не закрывает его повторно и не падает', () => {
      create();
      type('Food');
      submit();
      fixture.destroy();
      request.next({});
      expect(close).not.toHaveBeenCalled();
    });
  });
});
