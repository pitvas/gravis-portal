import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthFlowService, Flow } from '../../../services/auth-flow';
import { accessibleName, typeInto, visibleLabel, visibleText } from '../../../testing/dom';
import { stubWebStorage } from '../../../testing/memory-storage';
import { AuthVerify } from './auth-verify';

const CASES: Record<
  Flow,
  {
    send: string;
    verify: string;
    emailUrl: string;
    nextUrl: string;
    h1: string;
    subtitle: string;
    length: number;
    placeholder: string;
    tokenKey: string;
    sendFailure: string;
  }
> = {
  register: {
    send: '/api/auth/send-code',
    verify: '/api/auth/verify-code',
    emailUrl: '/auth/register/email',
    nextUrl: '/auth/register/details',
    h1: 'Verify your email',
    subtitle: 'Enter the 6-digit code from the email we sent to x@y.co',
    length: 6,
    placeholder: '123456',
    tokenKey: 'verificationToken',
    sendFailure: 'Failed to send verification code',
  },
  reset: {
    send: '/api/auth/password-reset/send-code',
    verify: '/api/auth/password-reset/verify-code',
    emailUrl: '/auth/reset/email',
    nextUrl: '/auth/reset/password',
    h1: 'Check your email',
    subtitle: 'If an account exists for x@y.co, we sent an 8-digit code to that address',
    length: 8,
    placeholder: '12345678',
    tokenKey: 'resetToken',
    sendFailure: 'Failed to send reset code',
  },
};

const T0 = new Date('2026-12-15T10:00:00Z').getTime();
// Пауза между очисткой live-региона и новым текстом (ANNOUNCE_DELAY_MS в компоненте).
const ANNOUNCE = 100;

describe.each<Flow>(['register', 'reset'])('AuthVerify (flow: %s)', (flow) => {
  const c = CASES[flow];
  const code = '1234567890'.slice(0, c.length);
  let fixture: ComponentFixture<AuthVerify>;
  let flows: AuthFlowService;
  let httpMock: HttpTestingController;
  let navigate: ReturnType<typeof vi.fn>;

  const root = (): HTMLElement => fixture.nativeElement;
  const input = () => root().querySelector('input') as HTMLInputElement;
  const form = () => root().querySelector('form') as HTMLFormElement;
  const next = () => root().querySelector('button[mat-flat-button]') as HTMLButtonElement;
  const back = () => root().querySelector('.nav button[mat-button]') as HTMLButtonElement;
  const resend = () => root().querySelector('button[mat-stroked-button]') as HTMLButtonElement;
  const alertText = () => visibleText(root().querySelector('[role="alert"]'));
  const status = () => root().querySelector('[role="status"]') as HTMLElement;
  const state = () => flows.state(flow);

  function create(): void {
    fixture = TestBed.createComponent(AuthVerify);
    fixture.detectChanges();
  }

  // Прокручивает время и перерисовывает: секундный тик меняет сигнал, DOM обновится после CD.
  function elapse(ms: number): void {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  }

  const submitCode = (value = code) => {
    typeInto(input(), value);
    form().dispatchEvent(new Event('submit'));
  };

  beforeEach(() => {
    stubWebStorage();
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate } },
        { provide: ActivatedRoute, useValue: { snapshot: { data: { flow } } } },
      ],
    });
    flows = TestBed.inject(AuthFlowService);
    flows.state(flow).email.set('x@y.co');
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    fixture?.destroy();
    // До useRealTimers: шпион стоит на фейковом setTimeout, и снятый позже (Vitest делает это сам после
    // файла) вернул бы фейк следующему файлу того же воркера.
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('тексты шага по флоу, длина кода и placeholder', () => {
    create();
    expect(visibleText(root().querySelector('app-auth-card h1'))).toBe(c.h1);
    expect(visibleText(root().querySelector('app-auth-card .subtitle'))).toBe(c.subtitle);
    expect(input().getAttribute('placeholder')).toBe(c.placeholder);
    expect(input().getAttribute('maxlength')).toBe(String(c.length));
    expect(input().getAttribute('name')).toBe('code');
    expect(input().getAttribute('autocapitalize')).toBe('none');
    expect(input().getAttribute('spellcheck')).toBe('false');
    expect(visibleText(next())).toBe('Verify');
  });

  it('длинный адрес в подзаголовке переносится (overflow-wrap:anywhere)', () => {
    create();
    expect(root().querySelector('app-auth-card .subtitle span span')?.className).toContain(
      '[overflow-wrap:anywhere]',
    );
  });

  describe('валидация кода: Verify aria-disabled, пока код неполный', () => {
    it.each(['', '1', 'abcdefgh', '12 45 78', 'x'.repeat(8)])('«%s»', (v) => {
      create();
      typeInto(input(), v);
      fixture.detectChanges();
      expect(next().getAttribute('aria-disabled')).toBe('true');
      form().dispatchEvent(new Event('submit'));
      httpMock.expectNone(c.verify);
    });

    it('на один символ короче и на один длиннее — невалидны', () => {
      create();
      for (const v of [code.slice(0, -1), code + '1']) {
        typeInto(input(), v);
        fixture.detectChanges();
        expect(next().getAttribute('aria-disabled')).toBe('true');
      }
    });

    it('ровно нужное число цифр (с ведущим нулём) — валиден', () => {
      create();
      typeInto(input(), '0' + code.slice(1));
      fixture.detectChanges();
      expect(next().getAttribute('aria-disabled')).toBeNull();
    });

    it('пустая форма: Enter показывает ошибку и фокусирует поле', () => {
      create();
      form().dispatchEvent(new Event('submit'));
      fixture.detectChanges();
      expect(root().textContent).toContain('Code is required');
      expect(document.activeElement).toBe(input());
    });

    it('сообщение о длине называет нужное число цифр', () => {
      create();
      typeInto(input(), '12');
      input().dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      expect(root().textContent).toContain(`Code must be ${c.length} digits`);
    });
  });

  describe('проверка кода', () => {
    it('verified:true: токен в памяти, переход на следующий шаг; тело запроса — email и код', () => {
      create();
      submitCode();
      const req = httpMock.expectOne(c.verify);
      expect(req.request.body).toEqual({ email: 'x@y.co', code });
      req.flush({ verified: true, [c.tokenKey]: 'TOKEN' });

      expect(navigate).toHaveBeenCalledWith([c.nextUrl]);
      expect(state().token()).toBe('TOKEN');
      const other = flows.state(flow === 'register' ? 'reset' : 'register');
      expect(other.token()).toBeNull();
    });

    it('верный код без токена в ответе — сбой «Failed to verify code», перехода нет', () => {
      create();
      submitCode();
      httpMock.expectOne(c.verify).flush({ verified: true });
      fixture.detectChanges();
      expect(alertText()).toBe('Failed to verify code');
      expect(navigate).not.toHaveBeenCalled();
    });

    it('invalid: mat-error, aria-invalid, фокус в поле, без role=alert, поле не очищено', () => {
      create();
      submitCode();
      httpMock.expectOne(c.verify).flush({ verified: false, reason: 'invalid' });
      fixture.detectChanges();

      expect(navigate).not.toHaveBeenCalled();
      expect(alertText()).toBe('');
      expect(visibleText(root().querySelector('mat-error'))).toBe('Code is incorrect or expired');
      expect(input().getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(input());
      expect(input().value).toBe(code);
      const describedBy = input().getAttribute('aria-describedby') ?? '';
      expect(describedBy.split(' ')).toContain(root().querySelector('mat-error')!.id);
    });

    it('правка поля снимает ошибку invalid', () => {
      create();
      submitCode();
      httpMock.expectOne(c.verify).flush({ verified: false, reason: 'invalid' });
      fixture.detectChanges();
      typeInto(input(), code.split('').reverse().join(''));
      fixture.detectChanges();
      expect(root().querySelector('mat-error')).toBeNull();
      expect(input().getAttribute('aria-invalid')).toBe('false');
    });

    it('attempts_exceeded: текст про новый код, фокус в поле, Verify не заблокирована', () => {
      create();
      submitCode();
      httpMock.expectOne(c.verify).flush({ verified: false, reason: 'attempts_exceeded' });
      fixture.detectChanges();

      expect(visibleText(root().querySelector('mat-error'))).toBe(
        'Too many attempts — request a new code',
      );
      expect(document.activeElement).toBe(input());
      expect(alertText()).toBe('');
      expect(next().getAttribute('aria-disabled')).toBeNull();

      // повтор безвреден: уходит ещё один запрос, ответ тот же
      form().dispatchEvent(new Event('submit'));
      httpMock.expectOne(c.verify).flush({ verified: false, reason: 'attempts_exceeded' });
    });

    it.each([
      ['сеть', 0],
      ['500', 500],
    ])('%s: область ошибки «Failed to verify code»', (_n, status) => {
      create();
      submitCode();
      const req = httpMock.expectOne(c.verify);
      if (status === 0) req.error(new ProgressEvent('error'));
      else req.flush(null, { status, statusText: 'Err' });
      fixture.detectChanges();
      expect(alertText()).toBe('Failed to verify code');
      expect(navigate).not.toHaveBeenCalled();
    });

    it('RATE_LIMITED: «Too many requests. Try again in N min.»', () => {
      create();
      submitCode();
      httpMock
        .expectOne(c.verify)
        .flush(
          { error: 'x', code: 'RATE_LIMITED' },
          { status: 429, statusText: 'x', headers: { 'Retry-After': '600' } },
        );
      fixture.detectChanges();
      expect(alertText()).toBe('Too many requests. Try again in 10 min.');
    });

    it('двойная отправка — один запрос; Verify, Back и Resend aria-disabled, фокус на Verify', () => {
      create();
      typeInto(input(), code);
      next().focus();
      form().dispatchEvent(new Event('submit'));
      form().dispatchEvent(new Event('submit'));
      fixture.detectChanges();

      expect(next().disabled).toBe(false);
      for (const b of [next(), back(), resend()])
        expect(b.getAttribute('aria-disabled')).toBe('true');
      expect(document.activeElement).toBe(next());
      httpMock.expectOne(c.verify).flush({ verified: false, reason: 'invalid' });
    });

    it('ошибка запроса снимается правкой кода', () => {
      create();
      submitCode();
      httpMock.expectOne(c.verify).flush(null, { status: 500, statusText: 'Err' });
      fixture.detectChanges();
      typeInto(input(), '0' + code.slice(1));
      fixture.detectChanges();
      expect(alertText()).toBe('');
    });
  });

  describe('«Back»', () => {
    it('ведёт на шаг email своего флоу, email подставлен; токена нет', () => {
      create();
      back().click();
      expect(navigate).toHaveBeenCalledWith([c.emailUrl]);
      expect(state().draft()).toBe('x@y.co');
      expect(state().email()).toBe('x@y.co');
    });

    it('кнопка type="button" в карточке, шаг 2 из 3; Enter в поле её не нажимает', () => {
      create();
      expect(back().getAttribute('type')).toBe('button');
      expect(root().querySelector('app-auth-card .nav')!.contains(back())).toBe(true);
      expect(visibleText(root().querySelector('app-auth-card .step'))).toBe('Step 2 of 3');
      typeInto(input(), code);
      form().dispatchEvent(new Event('submit'));
      expect(navigate).not.toHaveBeenCalled();
      httpMock.expectOne(c.verify).flush({ verified: false, reason: 'invalid' });
    });
  });

  describe('«Resend code»: кулдаун', () => {
    it('в кулдауне: «Resend in m:ss», aria-disabled, имя «Resend code», type=button', () => {
      state().cooldownUntil.set(T0 + 42_000);
      create();

      expect(visibleLabel(resend())).toContain('Resend in 0:42');
      expect(resend().getAttribute('aria-disabled')).toBe('true');
      expect(resend().getAttribute('type')).toBe('button');
      expect(resend().disabled).toBe(false);
      expect(accessibleName(resend())).toBe('Resend code');
      expect(resend().querySelector('.tabular-nums')?.getAttribute('aria-hidden')).toBe('true');
    });

    it('полная минута показывается как 1:00', () => {
      state().cooldownUntil.set(T0 + 60_000);
      create();
      expect(visibleLabel(resend())).toContain('Resend in 1:00');
    });

    it('клик и Enter в кулдауне ничего не шлют, фокус остаётся на кнопке', () => {
      state().cooldownUntil.set(T0 + 42_000);
      create();
      resend().focus();
      resend().click();
      fixture.detectChanges();

      httpMock.expectNone(c.send);
      expect(document.activeElement).toBe(resend());
    });

    it('отсчёт идёт от метки: каждую секунду подпись меняется, доступное имя — нет, status пуст', () => {
      state().cooldownUntil.set(T0 + 3_000);
      create();
      const seen: string[] = [];
      for (let i = 0; i < 3; i++) {
        seen.push(visibleLabel(resend()));
        expect(accessibleName(resend())).toBe('Resend code');
        elapse(1000);
      }
      expect(seen).toEqual(['Resend in 0:03', 'Resend in 0:02', 'Resend in 0:01']);
      // по секундам ничего не объявляется
      expect(status().textContent).toBe('');
    });

    it('по окончании подпись «Resend code», кнопка активна, фокус не двигается, status объявляет готовность', () => {
      state().cooldownUntil.set(T0 + 2_000);
      create();
      resend().focus();
      elapse(2_000);

      expect(visibleLabel(resend())).toBe('Resend code');
      expect(resend().getAttribute('aria-disabled')).toBeNull();
      expect(document.activeElement).toBe(resend());

      elapse(ANNOUNCE);
      expect(status().textContent).toBe('You can request a new code now');
    });

    it('открыли страницу после конца кулдауна: готовность не объявляется', () => {
      state().cooldownUntil.set(T0 - 1);
      create();
      elapse(1_000 + ANNOUNCE);
      expect(status().textContent).toBe('');
      expect(visibleLabel(resend())).toBe('Resend code');
    });

    it('вкладка «проспала» минуту: таймеры не сработали, но после пробуждения отсчёт верный', () => {
      state().cooldownUntil.set(T0 + 42_000);
      create();
      // Часы ушли на 61 с вперёд, пока таймеры спали (фоновая вкладка).
      vi.setSystemTime(T0 + 61_000);
      elapse(1_000);

      expect(visibleLabel(resend())).toBe('Resend code');
      expect(resend().getAttribute('aria-disabled')).toBeNull();
    });

    it('возврат на вкладку обновляет отсчёт сразу, без ожидания таймера', () => {
      state().cooldownUntil.set(T0 + 42_000);
      create();
      vi.setSystemTime(T0 + 30_000);
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      fixture.detectChanges();

      expect(visibleLabel(resend())).toContain('Resend in 0:12');
    });

    it('кулдаун переживает уход со страницы и возврат', () => {
      state().cooldownUntil.set(T0 + 42_000);
      create();
      fixture.destroy();
      vi.setSystemTime(T0 + 10_000);
      create();
      expect(visibleLabel(resend())).toContain('Resend in 0:32');
    });

    it('таймер отсчёта ставится на ближайшую смену секунды и снимается с уходом со страницы', () => {
      const set = vi.spyOn(globalThis, 'setTimeout');
      const clear = vi.spyOn(globalThis, 'clearTimeout');
      // 42,337 с до конца: подпись сменится через 337 мс — необычная задержка отличает наш таймер.
      state().cooldownUntil.set(T0 + 42_337);
      create();

      const idx = set.mock.calls.findIndex(([, delay]) => delay === 337);
      expect(idx).toBeGreaterThanOrEqual(0);
      const id = set.mock.results[idx].value;
      expect(clear).not.toHaveBeenCalledWith(id);

      fixture.destroy();
      expect(clear).toHaveBeenCalledWith(id);
    });

    it('когда кулдауна нет, таймер отсчёта не ставится', () => {
      const set = vi.spyOn(globalThis, 'setTimeout');
      state().cooldownUntil.set(0);
      create();
      elapse(5_000);
      // Секундных таймеров отсчёта нет: единственная задержка 1000 — у отсчёта.
      expect(set.mock.calls.filter(([, delay]) => delay === 1000)).toHaveLength(0);
    });

    it('отсчёт не держит приложение нестабильным', async () => {
      vi.useRealTimers();
      state().cooldownUntil.set(Date.now() + 3_000);
      create();
      const started = Date.now();
      await TestBed.inject(ApplicationRef).whenStable();
      await fixture.whenStable();
      expect(Date.now() - started).toBeLessThan(1_000);
      fixture.destroy();
    });
  });

  describe('«Resend code»: отправка', () => {
    beforeEach(() => state().cooldownUntil.set(0));

    it('Resend стоит непосредственно перед Verify в одном ряду', () => {
      create();
      expect(resend().nextElementSibling).toBe(next());
      expect(resend().parentElement).toBe(next().parentElement);
      expect(resend().getAttribute('type')).toBe('button');
      expect(next().getAttribute('type')).toBe('submit');
    });

    it('готова: обычная кнопка «Resend code»', () => {
      create();
      expect(visibleLabel(resend())).toBe('Resend code');
      expect(resend().getAttribute('aria-disabled')).toBeNull();
    });

    it('клик: «Sending…», aria-disabled, имя то же, фокус на кнопке', () => {
      create();
      resend().focus();
      resend().click();
      fixture.detectChanges();

      const req = httpMock.expectOne(c.send);
      expect(req.request.body).toEqual({ email: 'x@y.co' });
      expect(visibleLabel(resend())).toBe('Sending…');
      expect(resend().getAttribute('aria-disabled')).toBe('true');
      expect(accessibleName(resend())).toBe('Resend code');
      expect(document.activeElement).toBe(resend());
      req.flush({ success: true });
    });

    it('двойной клик — один запрос', () => {
      create();
      resend().click();
      resend().click();
      httpMock.expectOne(c.send).flush({ success: true });
    });

    it('успех: кулдаун 60 с, «Code sent», код очищен, ошибка снята, фокус остаётся на кнопке', () => {
      create();
      submitCode();
      httpMock.expectOne(c.verify).flush({ verified: false, reason: 'invalid' });
      fixture.detectChanges();
      expect(root().querySelector('mat-error')).not.toBeNull();

      resend().focus();
      resend().click();
      httpMock.expectOne(c.send).flush({ success: true });
      fixture.detectChanges();

      expect(input().value).toBe('');
      expect(root().querySelector('mat-error')).toBeNull();
      expect(visibleLabel(resend())).toContain('Resend in 1:00');
      expect(resend().getAttribute('aria-disabled')).toBe('true');
      expect(document.activeElement).toBe(resend());
      // регион сначала очищен и только потом получает текст
      expect(status().textContent).toBe('');
      elapse(ANNOUNCE);
      expect(status().textContent).toBe('Code sent');
    });

    it('новое объявление сначала очищает регион, даже если там уже был текст', () => {
      state().cooldownUntil.set(T0 + 1_000);
      create();
      elapse(1_000);
      elapse(ANNOUNCE);
      expect(status().textContent).toBe('You can request a new code now');

      resend().click();
      httpMock.expectOne(c.send).flush({ success: true });
      fixture.detectChanges();
      expect(status().textContent).toBe('');
      elapse(ANNOUNCE);
      expect(status().textContent).toBe('Code sent');
    });

    it('429 CODE_COOLDOWN на кнопке: остаёмся на шаге, отсчёт из Retry-After, статус, без ошибки', () => {
      create();
      resend().click();
      httpMock
        .expectOne(c.send)
        .flush(
          { error: 'x', code: 'CODE_COOLDOWN' },
          { status: 429, statusText: 'x', headers: { 'Retry-After': '42' } },
        );
      fixture.detectChanges();

      expect(navigate).not.toHaveBeenCalled();
      expect(alertText()).toBe('');
      expect(visibleLabel(resend())).toContain('Resend in 0:42');
      elapse(ANNOUNCE);
      expect(status().textContent).toBe('A code was sent a moment ago. Check your email.');
      httpMock.expectNone(c.send);
    });

    it.each([
      ['CODE_HOURLY_LIMIT', 'Too many codes requested for this email. Try again in 5 min.'],
      ['RATE_LIMITED', 'Too many requests. Try again in 5 min.'],
    ])('%s: область ошибки, кулдауна нет, снова «Resend code»', (code429, text) => {
      create();
      resend().click();
      httpMock
        .expectOne(c.send)
        .flush(
          { error: 'x', code: code429 },
          { status: 429, statusText: 'x', headers: { 'Retry-After': '300' } },
        );
      fixture.detectChanges();

      expect(alertText()).toBe(text);
      expect(visibleLabel(resend())).toBe('Resend code');
      expect(resend().getAttribute('aria-disabled')).toBeNull();
      expect(state().cooldownUntil()).toBe(0);
    });

    it('сбой сети: «Failed to send …», кулдауна нет', () => {
      create();
      resend().click();
      httpMock.expectOne(c.send).error(new ProgressEvent('error'));
      fixture.detectChanges();

      expect(alertText()).toBe(c.sendFailure);
      expect(visibleLabel(resend())).toBe('Resend code');
      expect(state().cooldownUntil()).toBe(0);
    });

    it('в доступном дереве один постоянный регион role=status (sr-only) в карточке', () => {
      create();
      const regions = root().querySelectorAll('[role="status"]');
      expect(regions).toHaveLength(1);
      expect(regions[0].classList.contains('sr-only')).toBe(true);
      expect(regions[0].tagName).toBe('P');
      expect(root().querySelector('app-auth-card')!.contains(regions[0])).toBe(true);
    });
  });

  it('токен подтверждения не попадает в URL и хранилища', () => {
    create();
    submitCode();
    httpMock.expectOne(c.verify).flush({ verified: true, [c.tokenKey]: 'SECRET-TOKEN' });
    expect(JSON.stringify(navigate.mock.calls)).not.toContain('SECRET');
    expect(JSON.stringify((localStorage as Storage & { dump(): unknown }).dump())).not.toContain(
      'SECRET',
    );
    expect(sessionStorage.length).toBe(0);
  });
});
