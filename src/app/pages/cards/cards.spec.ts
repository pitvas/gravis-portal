import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { CardsService } from '../../services/cards';
import { PlayDialog } from '../../components/play-dialog/play-dialog';
import { Cards } from './cards';

describe('Cards: открытие PlayDialog', () => {
  it('передаёт restoreFocus = кнопка Play (пункт меню к моменту закрытия уничтожен)', async () => {
    const open = vi.fn();
    const cards = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [
        `${i}`,
        { title: `t${i}`, definition: `d${i}`, notes: '' },
      ]),
    );
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialog, useValue: { open } },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'c1' })) } },
        {
          provide: CardsService,
          useValue: {
            cards: signal(cards),
            isLoading: signal(false),
            hasError: signal(false),
            loadCards: vi.fn(),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(Cards);
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.onPlayModeThird();

    const [component, config] = open.mock.calls[0];
    expect(component).toBe(PlayDialog);
    const playButton = (fixture.nativeElement as HTMLElement).querySelector(
      'button[aria-haspopup="menu"]',
    );
    expect(playButton).not.toBeNull();
    expect(config.restoreFocus).toBe(playButton);
    expect(config.data.quiz).toBe(true);
  });
});
