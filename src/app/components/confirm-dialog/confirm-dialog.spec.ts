import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { ConfirmDialog, confirmDialogConfig } from './confirm-dialog';

describe('ConfirmDialog', () => {
  it('конфиг: alertdialog и ariaDescribedBy на id абзаца сообщения', () => {
    const data = { title: 'Delete Card', message: 'Sure?' };
    const config = confirmDialogConfig(data);
    expect(config.role).toBe('alertdialog');
    expect(config.data).toBe(data);

    TestBed.configureTestingModule({
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(ConfirmDialog);
    fixture.detectChanges();
    const message = (fixture.nativeElement as HTMLElement).querySelector(
      `#${config.ariaDescribedBy}`,
    )!;
    expect(message.textContent).toContain('Sure?');
  });

  it('Delete — красная кнопка через токены (не color=warn), текст сообщения переносится', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { title: 'T', message: 'x'.repeat(300) } },
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(ConfirmDialog);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const del = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent!.includes('Delete'),
    )!;
    expect(del.classList).toContain('confirm-delete');
    expect(del.className).not.toContain('warn');
    expect(root.querySelector('p')!.className).toContain('break-words');
  });
});
