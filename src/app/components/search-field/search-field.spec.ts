import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SearchService } from '../../services/search';
import { SearchField } from './search-field';

describe('SearchField', () => {
  let fixture: ComponentFixture<SearchField>;
  let search: SearchService;

  const el = () => fixture.nativeElement as HTMLElement;
  const field = () => el().querySelector<HTMLInputElement>('input')!;
  const clearBtn = () => el().querySelector<HTMLButtonElement>('button[aria-label="Clear search"]');
  const searchBtn = () => el().querySelector<HTMLButtonElement>('button[aria-label="Search"]');
  const type = (value: string) => {
    field().value = value;
    field().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const key = (name: string) => {
    const e = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
    field().dispatchEvent(e);
    fixture.detectChanges();
    return e;
  };
  const create = (variant: 'header' | 'drawer' = 'header') => {
    fixture = TestBed.createComponent(SearchField);
    fixture.componentRef.setInput('variant', variant);
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    search = TestBed.inject(SearchService);
    search.enter('categories');
  });

  afterEach(() => vi.useRealTimers());

  describe('разметка и доступность', () => {
    it('type=search, maxlength=100, имя и подсказка по области, поле не disabled', () => {
      create();
      expect(field().type).toBe('search');
      expect(field().maxLength).toBe(100);
      expect(field().name).toBe('q');
      expect(field().getAttribute('aria-label')).toBe('Search categories');
      expect(field().placeholder).toBe('Search categories');
      expect(field().disabled).toBe(false);
      expect(el().querySelector('form')!.getAttribute('role')).toBe('search');
      expect(field().getAttribute('autocomplete')).toBe('off');
      expect(field().getAttribute('spellcheck')).toBe('false');
    });

    it('подпись следует за областью страницы', () => {
      create();
      search.enter('cards');
      fixture.detectChanges();
      expect(field().getAttribute('aria-label')).toBe('Search cards');
      expect(field().placeholder).toBe('Search cards');
    });

    it('шрифт 16 px (text-base), рамка text-muted, родной крестик скрыт, фокус-кольцо есть', () => {
      create();
      const cls = field().className;
      expect(cls).toContain('text-base');
      expect(cls).toContain('border-text-muted');
      expect(cls).toContain('[&::-webkit-search-cancel-button]:appearance-none');
      expect(cls).toContain('focus-visible:outline-primary-700');
      expect(cls).not.toContain('focus:outline-none');
    });

    it('крестик виден только при непустом поле, 32×32 в шапке', () => {
      create();
      expect(clearBtn()).toBeNull();
      type('a');
      expect(clearBtn()!.classList).toContain('w-8');
      expect(clearBtn()!.classList).toContain('h-8');
      expect(clearBtn()!.type).toBe('button');
    });

    it('в шапке нет кнопки Search, id и aria-связок нет (оба экземпляра в DOM)', () => {
      create();
      expect(searchBtn()).toBeNull();
      expect(el().querySelector('[id], [aria-controls], [aria-labelledby]')).toBeNull();
    });

    it('drawer: h-11, enterkeyhint=search, кнопка Search type=submit 44×44, крестик 36×36', () => {
      create('drawer');
      expect(field().className).toContain('h-11');
      expect(field().getAttribute('enterkeyhint')).toBe('search');
      expect(searchBtn()!.type).toBe('submit');
      expect(searchBtn()!.className).toContain('border-transparent');
      expect(searchBtn()!.className).not.toContain('border-0');
      expect(searchBtn()!.className).toContain('w-11 h-11');
      type('a');
      expect(clearBtn()!.classList).toContain('w-9');
      expect(clearBtn()!.classList).toContain('h-9');
    });
  });

  describe('шапка: живой поиск', () => {
    it('применяет запрос через 300 мс после последней буквы, не раньше', () => {
      create();
      type('p');
      vi.advanceTimersByTime(200);
      type('pass');
      vi.advanceTimersByTime(299);
      expect(search.query()).toBe('');
      vi.advanceTimersByTime(1);
      expect(search.query()).toBe('pass');
    });

    it('запрос применяется без пробелов по краям; одни пробелы запроса не дают', () => {
      create();
      type('  pass  ');
      vi.advanceTimersByTime(300);
      expect(search.query()).toBe('pass');

      type('   ');
      vi.advanceTimersByTime(300);
      expect(search.query()).toBe('');
    });

    it('набираемый пробел в конце слова не пропадает из поля', () => {
      create();
      type('pass ');
      vi.advanceTimersByTime(300);
      expect(search.query()).toBe('pass');
      expect(field().value).toBe('pass ');
    });

    it('Enter применяет сразу и отменяет отложенное применение', () => {
      create();
      type('pass');
      const e = key('Enter');
      expect(e.defaultPrevented).toBe(true);
      expect(search.query()).toBe('pass');
      type('passport');
      key('Enter');
      expect(search.query()).toBe('passport');
      vi.advanceTimersByTime(500);
      expect(search.query()).toBe('passport');
    });

    it('Esc в непустом поле очищает запрос и держит фокус в поле; preventDefault против родного сброса', () => {
      create();
      type('pass');
      key('Enter');
      field().focus();
      const e = key('Escape');
      expect(e.defaultPrevented).toBe(true);
      expect(search.query()).toBe('');
      expect(field().value).toBe('');
      expect(document.activeElement).toBe(field());
    });

    it('Esc в пустом поле ничего не делает', () => {
      create();
      key('Escape');
      expect(search.query()).toBe('');
    });

    it('Esc отменяет ещё не применённый debounce', () => {
      create();
      type('pass');
      key('Escape');
      vi.advanceTimersByTime(500);
      expect(search.query()).toBe('');
    });

    it('крестик очищает, возвращает фокус в поле и не оставляет отложенного запроса', () => {
      create();
      document.body.appendChild(el());
      type('pass');
      key('Enter');
      clearBtn()!.click();
      fixture.detectChanges();
      expect(search.query()).toBe('');
      expect(field().value).toBe('');
      expect(clearBtn()).toBeNull();
      expect(document.activeElement).toBe(field());
      el().remove();
    });

    it('стирание текста до пустого очищает запрос сразу, без паузы', () => {
      create();
      type('pass');
      key('Enter');
      type('');
      expect(search.query()).toBe('');
    });

    it('переход на другую страницу отменяет отложенный debounce: запрос не применяется', () => {
      create();
      type('pass');
      vi.advanceTimersByTime(200);
      search.enter('cards');
      fixture.detectChanges();
      vi.advanceTimersByTime(500);
      expect(search.query()).toBe('');
      expect(field().value).toBe('');
    });

    it('смена :id (область та же) тоже отменяет debounce и очищает поле', () => {
      create();
      search.enter('cards');
      fixture.detectChanges();
      type('pass');
      search.enter('cards');
      fixture.detectChanges();
      vi.advanceTimersByTime(500);
      expect(search.query()).toBe('');
      expect(field().value).toBe('');
    });

    it('уничтожение компонента отменяет debounce', () => {
      create();
      type('pass');
      fixture.destroy();
      vi.advanceTimersByTime(500);
      expect(search.query()).toBe('');
    });

    it('то же слово после Esc снова ищется (без distinctUntilChanged)', () => {
      create();
      type('pass');
      vi.advanceTimersByTime(300);
      expect(search.query()).toBe('pass');
      key('Escape');
      type('pass');
      vi.advanceTimersByTime(300);
      expect(search.query()).toBe('pass');
    });

    it('вход на страницу до отработки effect: пауза запрос не применяет', () => {
      // Фейковый setTimeout запустил бы планировщик Angular внутри advanceTimersByTime, и
      // effect успел бы сбросить черновик раньше паузы. Подменяем только таймер и часы RxJS.
      vi.useRealTimers();
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
      create();
      type('pass');
      vi.advanceTimersByTime(299);
      search.enter('cards');
      vi.advanceTimersByTime(1);
      expect(search.query()).toBe('');
    });

    it('внешний сброс запроса («Clear» в строке) очищает поле', () => {
      create();
      type('pass');
      key('Enter');
      search.clear();
      fixture.detectChanges();
      expect(field().value).toBe('');
    });
  });

  describe('IME-композиция', () => {
    const composeInput = (value: string) => {
      field().value = value;
      field().dispatchEvent(new InputEvent('input', { isComposing: true }));
      fixture.detectChanges();
    };

    it('во время композиции запрос не планируется; по compositionend — обычный debounce', () => {
      create();
      field().dispatchEvent(new Event('compositionstart'));
      composeInput('に');
      composeInput('にほ');
      vi.advanceTimersByTime(1000);
      expect(search.query()).toBe('');
      expect(field().value).toBe('にほ');

      field().dispatchEvent(new Event('compositionend'));
      vi.advanceTimersByTime(299);
      expect(search.query()).toBe('');
      vi.advanceTimersByTime(1);
      expect(search.query()).toBe('にほ');
    });

    it('начало композиции отменяет уже запланированный запрос', () => {
      create();
      type('ab');
      composeInput('abに');
      vi.advanceTimersByTime(500);
      expect(search.query()).toBe('');
    });

    it('Enter во время композиции (и keyCode 229) в шапке запрос не применяет', () => {
      create();
      field().dispatchEvent(new Event('compositionstart'));
      composeInput('にほ');
      field().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, cancelable: true }),
      );
      field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229 }));
      expect(search.query()).toBe('');
    });

    it('в drawer submit во время композиции запрос не применяет и меню не закрывает', () => {
      create('drawer');
      const submitted = vi.fn();
      fixture.componentInstance.submitted.subscribe(submitted);
      field().dispatchEvent(new Event('compositionstart'));
      composeInput('にほ');
      el()
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { cancelable: true }));
      expect(search.query()).toBe('');
      expect(submitted).not.toHaveBeenCalled();
    });
  });

  describe('drawer: отправка', () => {
    const submit = () => {
      el()
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { cancelable: true }));
      fixture.detectChanges();
    };

    it('ввод запроса не шлёт, даже спустя паузу', () => {
      create('drawer');
      type('pass');
      vi.advanceTimersByTime(1000);
      expect(search.query()).toBe('');
    });

    it('submit (кнопка или Enter) применяет запрос и сообщает о закрытии', () => {
      create('drawer');
      const submitted = vi.fn();
      fixture.componentInstance.submitted.subscribe(submitted);
      type('  pass ');
      submit();
      expect(search.query()).toBe('pass');
      expect(submitted).toHaveBeenCalledTimes(1);
    });

    it('Enter в поле drawer сам ничего не применяет: это работа submit формы', () => {
      create('drawer');
      type('pass');
      key('Enter');
      expect(search.query()).toBe('');
    });

    it('Search с пустым полем сбрасывает запрос и тоже закрывает меню', () => {
      create('drawer');
      const submitted = vi.fn();
      fixture.componentInstance.submitted.subscribe(submitted);
      search.apply('pass');
      fixture.detectChanges();
      type('');
      submit();
      expect(search.query()).toBe('');
      expect(submitted).toHaveBeenCalledTimes(1);
    });

    it('крестик сразу очищает применённый запрос и не закрывает меню', () => {
      create('drawer');
      const submitted = vi.fn();
      fixture.componentInstance.submitted.subscribe(submitted);
      search.apply('pass');
      fixture.detectChanges();
      expect(field().value).toBe('pass');
      clearBtn()!.click();
      fixture.detectChanges();
      expect(search.query()).toBe('');
      expect(field().value).toBe('');
      expect(submitted).not.toHaveBeenCalled();
    });

    it('Esc не меняет запрос и не очищает поле (родной сброс type=search погашен)', () => {
      create('drawer');
      search.apply('pass');
      fixture.detectChanges();
      type('pass more');
      const e = key('Escape');
      expect(e.defaultPrevented).toBe(true);
      expect(search.query()).toBe('pass');
      expect(field().value).toBe('pass more');
    });

    it('закрытие меню сбрасывает неотправленный текст к применённому запросу', () => {
      create('drawer');
      search.apply('pass');
      fixture.detectChanges();
      type('other');
      fixture.componentRef.setInput('open', false);
      fixture.detectChanges();
      expect(field().value).toBe('pass');
      expect(search.query()).toBe('pass');
    });
  });
});
