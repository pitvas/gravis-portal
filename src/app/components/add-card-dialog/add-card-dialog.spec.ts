import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Card } from '../../services/cards';
import { Subject } from 'rxjs';
import { AddCardDialog, AddCardDialogData } from './add-card-dialog';

describe('AddCardDialog', () => {
  let fixture: ComponentFixture<AddCardDialog>;
  let component: AddCardDialog;
  let close: ReturnType<typeof vi.fn>;
  let save: ReturnType<typeof vi.fn<AddCardDialogData['save']>>;
  let request: Subject<unknown>;
  let dialogRef: { close: ReturnType<typeof vi.fn>; disableClose: boolean };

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

  function create(card?: Card): void {
    close = vi.fn();
    request = new Subject<unknown>();
    save = vi.fn<AddCardDialogData['save']>(() => request);
    dialogRef = { close, disableClose: false };
    const data: AddCardDialogData = { card, save };
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialogRef, useValue: dialogRef },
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

  it('валидная форма: submit вызывает save, закрытие — только после успеха', () => {
    create();
    fill({ title: 'T', definition: 'D' });
    submit();
    expect(save).toHaveBeenCalledWith({ title: 'T', definition: 'D', notes: '' });
    expect(close).not.toHaveBeenCalled();
    request.next({});
    expect(close).toHaveBeenCalledWith({ title: 'T', definition: 'D', notes: '' });
  });

  it('невалидная форма: не закрывает, помечает поля, фокус на первом невалидном, ошибки видны', () => {
    create();
    fill({ title: 'T' });
    submit();
    expect(save).not.toHaveBeenCalled();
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
    expect(save).toHaveBeenCalledWith({ title: 'T', definition: 'D', notes: 'N' });
  });

  describe('сохранение', () => {
    const cancelButton = () => el().querySelector<HTMLButtonElement>('button[mat-dialog-close]')!;
    const alert = () => el().querySelector('[role="alert"]')!;
    const content = () => el().querySelector('mat-dialog-content')!;
    const live = () => el().querySelector('[role="status"]')!;
    const titleInput = () => el().querySelector<HTMLInputElement>('input')!;

    it('во время запроса: оверлей со спиннером, блокировки, статус', () => {
      create();
      fill({ title: 'T', definition: 'D' });
      expect(el().querySelector('.dialog-saving-overlay')).toBeNull();
      expect(live().textContent!.trim()).toBe('');
      titleInput().focus();
      submit();

      const overlay = el().querySelector('.dialog-saving-overlay')!;
      expect(overlay.querySelector('mat-progress-spinner')!.getAttribute('aria-hidden')).toBe(
        'true',
      );
      expect(dialogRef.disableClose).toBe(true);
      expect(cancelButton().disabled).toBe(true);
      el()
        .querySelectorAll<HTMLInputElement>('input, textarea')
        .forEach((f) => expect(f.readOnly).toBe(true));
      expect(live().textContent!.trim()).toBe('Saving…');
      expect(submitButton().textContent).toContain('Add');
      expect(document.activeElement).toBe(titleInput());
    });

    it('повторный submit во время запроса не вызывает save второй раз', () => {
      create();
      fill({ title: 'T', definition: 'D' });
      submit();
      submit();
      expect(save).toHaveBeenCalledTimes(1);
    });

    it('ошибка: диалог открыт, текст в role=alert, значения сохранены, блокировки сняты', () => {
      create();
      fill({ title: 'T', definition: 'D', notes: 'N' });
      titleInput().focus();
      submit();
      request.error(new Error('500'));
      fixture.detectChanges();

      expect(close).not.toHaveBeenCalled();
      expect(alert().textContent!.trim()).toBe('Failed to add card. Please try again.');
      expect(component.form.getRawValue()).toEqual({ title: 'T', definition: 'D', notes: 'N' });
      expect(dialogRef.disableClose).toBe(false);
      expect(component.isSaving()).toBe(false);
      expect(el().querySelector('.dialog-saving-overlay')).toBeNull();
      expect(cancelButton().disabled).toBe(false);
      expect(titleInput().readOnly).toBe(false);
      expect(live().textContent!.trim()).toBe('');
      expect(document.activeElement).toBe(titleInput());
    });

    it('алерт вне прокручиваемого content', () => {
      create();
      expect(alert()).not.toBeNull();
      expect(content().contains(alert())).toBe(false);
    });

    it('режим правки: текст ошибки про update', () => {
      create({ title: 'T', definition: 'D', notes: '' });
      submit();
      request.error(new Error('500'));
      fixture.detectChanges();
      expect(alert().textContent!.trim()).toBe('Failed to update card. Please try again.');
    });

    it('DEMO_FULL: свой текст в той же области, диалог открыт, ввод цел, «Add» снова доступна', () => {
      create();
      fill({ title: 'T', definition: 'D' });
      submitButton().focus();
      submit();
      request.error({ status: 403, error: { code: 'DEMO_FULL' } });
      fixture.detectChanges();

      expect(close).not.toHaveBeenCalled();
      expect(alert().textContent!.trim()).toBe('This demo is full. Create an account to add more.');
      expect(component.form.getRawValue().title).toBe('T');
      expect(submitButton().getAttribute('aria-disabled')).not.toBe('true');
      expect(document.activeElement).toBe(submitButton());
      expect(cancelButton().disabled).toBe(false);

      fill({ title: 'T2', definition: 'D' });
      expect(alert().textContent!.trim()).toBe('');
    });

    it('другая ошибка 403 — обычный текст', () => {
      create();
      fill({ title: 'T', definition: 'D' });
      submit();
      request.error({ status: 403, error: { code: 'OTHER' } });
      fixture.detectChanges();
      expect(alert().textContent!.trim()).toBe('Failed to add card. Please try again.');
    });

    it('изменение поля очищает ошибку; новая отправка тоже', () => {
      create();
      fill({ title: 'T', definition: 'D' });
      submit();
      request.error(new Error('500'));
      fixture.detectChanges();
      fill({ notes: 'x' });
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
      fill({ title: 'T', definition: 'D' });
      submit();
      request.error(new Error('500'));
      request = new Subject<unknown>();
      submit();
      expect(save).toHaveBeenCalledTimes(2);
      request.next({});
      expect(close).toHaveBeenCalledTimes(1);
    });

    it('запись не отменяется закрытием диалога: подписка на запрос жива после destroy', () => {
      create();
      fill({ title: 'T', definition: 'D' });
      submit();
      fixture.destroy();
      expect(request.observed).toBe(true);
    });

    it('ответ после уничтожения диалога не закрывает его повторно и не падает', () => {
      create();
      fill({ title: 'T', definition: 'D' });
      submit();
      fixture.destroy();
      request.next({});
      expect(close).not.toHaveBeenCalled();
    });
  });
});
