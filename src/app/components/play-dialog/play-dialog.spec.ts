import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { Card } from '../../services/cards';
import { Observable, Subject, of, throwError } from 'rxjs';
import { MIN_CARDS_TO_PLAY, PlayDialog, PlayDialogData } from './play-dialog';

// Игра открывается от MIN_CARDS_TO_PLAY карточек, поэтому набор ровно на пороге.
const TITLES = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const CARDS: Card[] = TITLES.map((title, i) => ({ title, definition: `def ${i + 1}`, notes: '' }));

const makeCards = (n: number): Card[] =>
  Array.from({ length: n }, (_, i) => ({ title: `t${i}`, definition: `d${i}`, notes: '' }));

describe('PlayDialog', () => {
  let fixture: ComponentFixture<PlayDialog>;

  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(sel: string) => el().querySelector(sel) as T;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const status = () => q('[role="status"]').textContent!.trim();
  const input = () => q<HTMLInputElement>('input');
  const type = async (value: string) => {
    input().value = value;
    input().dispatchEvent(new Event('input'));
    await settle();
  };
  const enter = async () => {
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
  };
  const btn = (text: string) =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent!.trim() === text) as
      HTMLButtonElement | undefined;
  const click = async (text: string) => {
    btn(text)!.click();
    await settle();
  };

  async function open(data: Partial<PlayDialogData>) {
    // Math.random = 0 даёт детерминированную перестановку; порядок читаем из компонента.
    TestBed.configureTestingModule({
      providers: [
        {
          provide: MAT_DIALOG_DATA,
          useValue: { load: () => of(CARDS), reversed: false, quiz: false, ...data },
        },
      ],
    });
    fixture = TestBed.createComponent(PlayDialog);
    await settle();
  }

  const current = () => fixture.componentInstance.currentCard()!;

  describe('флип', () => {
    beforeEach(() => open({}));

    it('карточка — нативная button, подсказка связана через aria-describedby', () => {
      const card = q<HTMLButtonElement>('button.card-container');
      expect(card.type).toBe('button');
      expect(
        el().querySelector('#' + card.getAttribute('aria-describedby'))!.textContent,
      ).toContain('Click the card to flip');
    });

    it('в карточке только phrasing content (нет div внутри button)', () => {
      expect(q('button.card-container').querySelector('div')).toBeNull();
    });

    it('скрытая сторона aria-hidden, после переворота — наоборот, объявляется новый текст', async () => {
      const front = q('.card-front');
      const back = q('.card-back');
      expect(front.getAttribute('aria-hidden')).toBeNull();
      expect(back.getAttribute('aria-hidden')).toBe('true');
      q('button.card-container').click();
      await settle();
      expect(q('.card-inner').classList).toContain('flipped');
      expect(front.getAttribute('aria-hidden')).toBe('true');
      expect(back.getAttribute('aria-hidden')).toBeNull();
      expect(status()).toBe(current().definition);
      q('button.card-container').click();
      await settle();
      expect(q('.card-inner').classList).not.toContain('flipped');
      expect(status()).toBe(current().title);
    });

    it('Next сбрасывает переворот и live-область, Back возвращает; границы disabled; счётчик', async () => {
      expect(btn('Back')!.getAttribute('aria-disabled')).toBe('true');
      expect(q('p:not([role]).font-medium').textContent).toContain('1 / 10');
      q('button.card-container').click();
      await click('Next');
      expect(q('.card-inner').classList).not.toContain('flipped');
      expect(status()).toBe(`2 / 10: ${current().title}`);
      expect(q('p:not([role]).font-medium').textContent).toContain('2 / 10');
      for (let i = 0; i < 8; i++) await click('Next');
      expect(btn('Next')!.getAttribute('aria-disabled')).toBe('true');
      await click('Back');
      expect(q('p:not([role]).font-medium').textContent).toContain('9 / 10');
    });

    it('Next на последней и Back на первой остаются фокусируемыми: aria-disabled без disabled', async () => {
      const back = btn('Back')!;
      expect(back.hasAttribute('disabled')).toBe(false);
      expect(back.getAttribute('aria-disabled')).toBe('true');
      for (let i = 0; i < 9; i++) await click('Next');
      const next = btn('Next')!;
      next.focus();
      expect(document.activeElement).toBe(next);
      expect(next.hasAttribute('disabled')).toBe(false);
      expect(next.getAttribute('aria-disabled')).toBe('true');
      await click('Next');
      expect(fixture.componentInstance.currentIndex()).toBe(9);
    });

    it('показывает все N карточек как перестановку без потерь', () => {
      const titles = fixture.componentInstance
        .cards()
        .map((c) => c.title)
        .sort();
      expect(titles).toEqual([...TITLES].sort());
    });
  });

  it('reversed: спереди definition, сзади title', async () => {
    await open({ reversed: true });
    expect(q('.card-front').textContent).toContain(current().definition);
    expect(q('.card-back').textContent).toContain(current().title);
  });

  describe('квиз', () => {
    beforeEach(() => open({ quiz: true }));

    it('Check disabled при пустом вводе', async () => {
      expect(btn('Check')!.disabled).toBe(true);
      await type('   ');
      expect(btn('Check')!.disabled).toBe(true);
    });

    it('поле связано с definition через aria-describedby; после Check definition остаётся в ячейке невидимым', async () => {
      const def = q('#quiz-definition');
      expect(input().getAttribute('aria-describedby')).toBe('quiz-definition');
      expect(def.textContent).toContain(current().definition);
      await type('x');
      await click('Check');
      expect(q('#quiz-definition')).toBe(def);
      expect(def.classList).toContain('invisible');
      expect(def.getAttribute('aria-hidden')).toBe('true');
    });

    it('ввод "  TITLE " засчитывается; поле readonly (не disabled), фокус в поле, live-область', async () => {
      await type(`  ${current().title.toUpperCase()} `);
      await click('Check');
      expect(input().readOnly).toBe(true);
      expect(input().disabled).toBe(false);
      expect(document.activeElement).toBe(input());
      expect(status()).toBe('Correct');
      expect(fixture.componentInstance.correctCount()).toBe(1);
    });

    it('неверный ответ объявляется с правильным ответом', async () => {
      await type('nope');
      await click('Check');
      expect(status()).toBe(`Wrong. Correct answer: ${current().title}`);
      expect(fixture.componentInstance.wrongCount()).toBe(1);
      expect(document.activeElement).toBe(input());
    });

    it('Enter: пустой ввод ничего не делает; иначе Check, затем Next', async () => {
      await enter();
      expect(fixture.componentInstance.checked()).toBe(false);
      await type('x');
      await enter();
      expect(fixture.componentInstance.checked()).toBe(true);
      await enter();
      expect(fixture.componentInstance.currentIndex()).toBe(1);
      expect(fixture.componentInstance.checked()).toBe(false);
      expect(status()).toBe(`2 / 10: ${current().definition}`);
      expect(document.activeElement).toBe(input());
    });

    async function answerAll() {
      for (let i = 0; i < CARDS.length; i++) {
        await type(i === 0 ? current().title : 'wrong');
        await enter(); // Check
        await enter(); // Next / Finish
      }
    }

    it('Enter на последней карточке завершает; фокус на заголовке, Correct + Wrong = Total', async () => {
      await answerAll();
      expect(fixture.componentInstance.showResults()).toBe(true);
      const title = q('h3');
      expect(document.activeElement).toBe(title);
      expect(title.getAttribute('tabindex')).toBe('-1');
      expect(title.textContent).toContain('1 correct, 9 wrong, 10 total');
      const { correctCount, wrongCount, answers } = fixture.componentInstance;
      expect(correctCount() + wrongCount()).toBe(answers().length);
      expect(answers().length).toBe(CARDS.length);
    });

    it('результаты — ul/li с sr-only статусом', async () => {
      await answerAll();
      const items = el().querySelectorAll('ul > li');
      expect(items.length).toBe(10);
      const region = el().querySelector('[role="region"]')!;
      expect(region.getAttribute('aria-label')).toBe('Answers');
      expect(region.getAttribute('tabindex')).toBe('0');
      expect(region.querySelector('ul')).not.toBeNull();
      expect(items[0].querySelector('.sr-only')!.textContent).toMatch(/^\s*Correct\./);
      expect(items[1].querySelector('.sr-only')!.textContent).toMatch(
        /Wrong\. Your answer: wrong\. Correct answer: \w+/,
      );
    });

    it('Retry обнуляет счётчики, возвращает к первой карточке, фокус в поле', async () => {
      await answerAll();
      await click('Retry');
      const c = fixture.componentInstance;
      expect([c.correctCount(), c.wrongCount(), c.currentIndex(), c.answers().length]).toEqual([
        0, 0, 0, 0,
      ]);
      expect(document.activeElement).toBe(input());
      expect(status()).toBe(`1 / 10: ${current().definition}`);
    });
  });

  describe('загрузка набора', () => {
    afterEach(() => vi.useRealTimers());

    const fakeTimers = () =>
      vi.useFakeTimers({
        toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
      });
    const body = () => q('mat-dialog-content [tabindex="-1"]');
    const flush = async (ms = 0) => {
      await vi.advanceTimersByTimeAsync(ms);
      await settle();
    };
    // load, который считает подписки и отмены: проверяем «одна загрузка» и отмену запроса.
    function spyLoad(subject: Subject<Card[]>) {
      const stats = { subscribed: 0, unsubscribed: 0 };
      const load = () =>
        new Observable<Card[]>((sub) => {
          stats.subscribed++;
          const inner = subject.subscribe(sub);
          return () => {
            stats.unsubscribed++;
            inner.unsubscribe();
          };
        });
      return { load, stats };
    }

    it('порог 10 экспортируется диалогом', () => {
      expect(MIN_CARDS_TO_PLAY).toBe(10);
    });

    it('одна загрузка при открытии; пока ждём, тело резервирует высоту и нет Back/Next/Check', async () => {
      fakeTimers();
      const subject = new Subject<Card[]>();
      const { load, stats } = spyLoad(subject);
      await open({ load });
      expect(stats.subscribed).toBe(1);
      expect(body().className).toContain('min-h-60');
      expect(btn('Back')).toBeUndefined();
      expect(btn('Next')).toBeUndefined();
      expect(btn('Check')).toBeUndefined();
      expect(btn('Close')).toBeDefined();
      expect(btn('Retry')).toBeUndefined();
    });

    it('первые 200 мс тело пустое, потом спиннер и «Loading cards…»', async () => {
      fakeTimers();
      await open({ load: () => new Subject<Card[]>() });
      await flush(199);
      expect(el().querySelector('mat-progress-spinner')).toBeNull();
      expect(body().textContent!.trim()).toBe('');
      await flush(1);
      const spinner = el().querySelector('mat-progress-spinner')!;
      expect(spinner.getAttribute('aria-hidden')).toBe('true');
      expect(body().textContent).toContain('Loading cards…');
    });

    it('ответ быстрее 200 мс: спиннера не было, таймер снят', async () => {
      fakeTimers();
      const subject = new Subject<Card[]>();
      await open({ load: () => subject });
      await flush(100);
      subject.next(makeCards(10));
      await flush();
      expect(el().querySelector('mat-progress-spinner')).toBeNull();
      await flush(500);
      expect(el().querySelector('mat-progress-spinner')).toBeNull();
      expect(fixture.componentInstance.cards().length).toBe(10);
      expect(q('p:not([role]).font-medium').textContent).toContain('1 / 10');
    });

    it('ответ медленнее 200 мс: спиннер появился, затем уступил место игре', async () => {
      fakeTimers();
      const subject = new Subject<Card[]>();
      await open({ load: () => subject });
      await flush(300);
      expect(el().querySelector('mat-progress-spinner')).not.toBeNull();
      subject.next(makeCards(12));
      await flush();
      expect(el().querySelector('mat-progress-spinner')).toBeNull();
      expect(q('button.card-container')).not.toBeNull();
      expect(fixture.componentInstance.cards().length).toBe(12);
    });

    it('закрытие окна (destroy) отменяет запрос', async () => {
      fakeTimers();
      const subject = new Subject<Card[]>();
      const { load, stats } = spyLoad(subject);
      await open({ load });
      fixture.destroy();
      expect(stats.unsubscribed).toBe(1);
      expect(subject.observed).toBe(false);
    });

    it('ошибка: текст, Retry справа, Close; Retry повторяет запрос и снова грузит', async () => {
      fakeTimers();
      let calls = 0;
      const subject = new Subject<Card[]>();
      await open({
        load: () => (++calls === 1 ? throwError(() => new Error('x')) : subject),
      });
      expect(el().textContent).toContain(
        "Couldn't load cards. Check your connection and try again.",
      );
      expect(status()).toBe('Could not load cards');
      expect(btn('Retry')).toBeDefined();
      expect(btn('Close')).toBeDefined();
      expect(btn('Back')).toBeUndefined();
      await click('Retry');
      expect(calls).toBe(2);
      expect(btn('Retry')).toBeUndefined();
      expect(status()).toBe('Loading cards');
      subject.next(makeCards(10));
      await flush();
      expect(status()).toBe('10 cards loaded');
      expect(q('button.card-container')).not.toBeNull();
    });

    it('ошибка после Retry не убивает конвейер: второй Retry снова шлёт запрос', async () => {
      let calls = 0;
      await open({
        load: () => (++calls < 3 ? throwError(() => new Error('x')) : of(makeCards(10))),
      });
      await click('Retry');
      expect(btn('Retry')).toBeDefined();
      await click('Retry');
      expect(calls).toBe(3);
      expect(q('button.card-container')).not.toBeNull();
    });

    it('Retry: фокус после него на теле окна, не в body', async () => {
      const subject = new Subject<Card[]>();
      let calls = 0;
      await open({ load: () => (++calls === 1 ? throwError(() => new Error('x')) : subject) });
      btn('Retry')!.focus();
      await click('Retry');
      expect(document.activeElement).toBe(body());
    });

    it('ошибка: фокус остаётся, где был', async () => {
      TestBed.configureTestingModule({
        providers: [
          {
            provide: MAT_DIALOG_DATA,
            useValue: {
              load: () => throwError(() => new Error('x')),
              reversed: false,
              quiz: false,
            },
          },
        ],
      });
      fixture = TestBed.createComponent(PlayDialog);
      document.body.appendChild(el());
      el().querySelector<HTMLElement>('button')!.focus();
      const closeBtn = btn('Close')!;
      closeBtn.focus();
      await settle();
      expect(document.activeElement).toBe(closeBtn);
      el().remove();
    });

    it('0 карточек: сообщение, играть нельзя, только Close', async () => {
      await open({ load: () => of([]) });
      expect(el().textContent).toContain(
        'This category has no cards. Add at least 10 cards to play.',
      );
      expect(status()).toBe('This category has no cards. Add at least 10 cards to play.');
      expect(btn('Close')).toBeDefined();
      expect(btn('Next')).toBeUndefined();
      expect(btn('Retry')).toBeUndefined();
      expect(el().querySelector('button.card-container')).toBeNull();
    });

    it('1 карточка: «only 1 card»; 9 карточек: «only 9 cards»', async () => {
      await open({ load: () => of(makeCards(1)) });
      expect(el().textContent).toContain(
        'This category has only 1 card. Add at least 10 cards to play.',
      );
      fixture.destroy();
      TestBed.resetTestingModule();
      await open({ load: () => of(makeCards(9)) });
      expect(el().textContent).toContain(
        'This category has only 9 cards. Add at least 10 cards to play.',
      );
      expect(btn('Next')).toBeUndefined();
    });

    it('игра на 10 карточках без ограничений: ровно 10, перестановка', async () => {
      const cards = makeCards(10);
      await open({ load: () => of(cards) });
      expect(
        fixture.componentInstance
          .cards()
          .map((c) => c.title)
          .sort(),
      ).toEqual(cards.map((c) => c.title).sort());
    });

    async function openWithDeferred(quiz: boolean) {
      const subject = new Subject<Card[]>();
      TestBed.configureTestingModule({
        providers: [
          { provide: MAT_DIALOG_DATA, useValue: { load: () => subject, reversed: false, quiz } },
        ],
      });
      fixture = TestBed.createComponent(PlayDialog);
      document.body.appendChild(el());
      await settle();
      return subject;
    }

    it('фокус был на Close: после загрузки переходит на флип-карточку', async () => {
      const subject = await openWithDeferred(false);
      btn('Close')!.focus();
      subject.next(makeCards(10));
      await settle();
      expect(document.activeElement).toBe(q('button.card-container'));
      el().remove();
    });

    it('фокус был на Close: в квизе после загрузки — в поле ответа', async () => {
      const subject = await openWithDeferred(true);
      btn('Close')!.focus();
      subject.next(makeCards(10));
      await settle();
      expect(document.activeElement).toBe(input());
      el().remove();
    });

    it('фокус ушёл на другой элемент: загрузка его не отбирает', async () => {
      const subject = await openWithDeferred(false);
      const other = document.createElement('button');
      document.body.appendChild(other);
      other.focus();
      subject.next(makeCards(10));
      await settle();
      expect(document.activeElement).toBe(other);
      other.remove();
      el().remove();
    });

    it('live-область: Loading cards, затем N cards loaded', async () => {
      const subject = await openWithDeferred(false);
      expect(status()).toBe('Loading cards');
      subject.next(makeCards(10));
      await settle();
      expect(status()).toBe('10 cards loaded');
      el().remove();
    });

    it('после загрузки игра работает как прежде: флип и объявление', async () => {
      await open({ load: () => of(makeCards(10)) });
      q('button.card-container').click();
      await settle();
      expect(status()).toBe(current().definition);
    });
  });

  it('Close закрывает диалог (кнопка с mat-dialog-close)', async () => {
    await open({});
    expect(btn('Close')!.hasAttribute('mat-dialog-close')).toBe(true);
  });
});
