import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { Card } from '../../services/cards';
import { PlayDialog, PlayDialogData } from './play-dialog';

const CARDS: Card[] = [
  { title: 'one', definition: 'first def', notes: '' },
  { title: 'two', definition: 'second def', notes: '' },
  { title: 'three', definition: 'third def', notes: '' },
];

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
          useValue: { cards: CARDS, reversed: false, quiz: false, ...data },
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
      expect(q('p:not([role]).font-medium').textContent).toContain('1 / 3');
      q('button.card-container').click();
      await click('Next');
      expect(q('.card-inner').classList).not.toContain('flipped');
      expect(status()).toBe(`2 / 3: ${current().title}`);
      expect(q('p:not([role]).font-medium').textContent).toContain('2 / 3');
      await click('Next');
      expect(btn('Next')!.getAttribute('aria-disabled')).toBe('true');
      await click('Back');
      expect(q('p:not([role]).font-medium').textContent).toContain('2 / 3');
    });

    it('Next на последней и Back на первой остаются фокусируемыми: aria-disabled без disabled', async () => {
      const back = btn('Back')!;
      expect(back.hasAttribute('disabled')).toBe(false);
      expect(back.getAttribute('aria-disabled')).toBe('true');
      await click('Next');
      await click('Next');
      const next = btn('Next')!;
      next.focus();
      expect(document.activeElement).toBe(next);
      expect(next.hasAttribute('disabled')).toBe(false);
      expect(next.getAttribute('aria-disabled')).toBe('true');
      await click('Next');
      expect(fixture.componentInstance.currentIndex()).toBe(2);
    });

    it('показывает все N карточек как перестановку без потерь', () => {
      const titles = fixture.componentInstance
        .cards()
        .map((c) => c.title)
        .sort();
      expect(titles).toEqual(['one', 'three', 'two']);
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
      expect(status()).toBe(`2 / 3: ${current().definition}`);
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
      expect(title.textContent).toContain('1 correct, 2 wrong, 3 total');
      const { correctCount, wrongCount, answers } = fixture.componentInstance;
      expect(correctCount() + wrongCount()).toBe(answers().length);
      expect(answers().length).toBe(CARDS.length);
    });

    it('результаты — ul/li с sr-only статусом', async () => {
      await answerAll();
      const items = el().querySelectorAll('ul > li');
      expect(items.length).toBe(3);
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
      expect(status()).toBe(`1 / 3: ${current().definition}`);
    });
  });

  it('Close закрывает диалог (кнопка с mat-dialog-close)', async () => {
    await open({});
    expect(btn('Close')!.hasAttribute('mat-dialog-close')).toBe(true);
  });
});
