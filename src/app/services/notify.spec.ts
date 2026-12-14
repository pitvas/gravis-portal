import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { NotifyService } from './notify';

describe('NotifyService', () => {
  let open: ReturnType<typeof vi.fn>;
  let notify: NotifyService;

  beforeEach(() => {
    open = vi.fn();
    TestBed.configureTestingModule({ providers: [{ provide: MatSnackBar, useValue: { open } }] });
    notify = TestBed.inject(NotifyService);
  });

  it('success: закрывается сама через 5 с, с кнопкой Close', () => {
    notify.success('Saved');
    expect(open).toHaveBeenCalledWith('Saved', 'Close', { duration: 5000 });
  });

  it('error: без автозакрытия (нет duration), assertive, с кнопкой Close', () => {
    notify.error('Failed');
    expect(open).toHaveBeenCalledTimes(1);
    const [message, action, config] = open.mock.calls[0];
    expect(message).toBe('Failed');
    expect(action).toBe('Close');
    expect(config.politeness).toBe('assertive');
    expect(config.duration).toBeUndefined();
  });
});
