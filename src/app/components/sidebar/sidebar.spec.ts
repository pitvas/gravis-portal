import type { Mock } from 'vitest';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Sidebar } from './sidebar';

@Component({ template: '' })
class Stub {}

describe('Sidebar', () => {
  let fixture: ComponentFixture<Sidebar>;
  let closed: Mock<() => void>;

  const aside = () => fixture.nativeElement.querySelector('aside') as HTMLElement;
  const closeButton = () =>
    fixture.nativeElement.querySelector('button[aria-label="Close menu"]') as HTMLButtonElement;
  const setOpen = async (open: boolean) => {
    fixture.componentRef.setInput('open', open);
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'category', component: Stub }])],
    });
    fixture = TestBed.createComponent(Sidebar);
    closed = vi.fn<() => void>();
    fixture.componentInstance.closed.subscribe(() => closed());
    await setOpen(false);
  });

  it('закрытый drawer скрыт от Tab и скринридера (drawer без drawer-open: visibility hidden в sidebar.scss)', () => {
    expect(aside().classList).toContain('drawer');
    expect(aside().classList).not.toContain('drawer-open');
  });

  it('открытый drawer видим и переносит фокус на кнопку закрытия', async () => {
    await setOpen(true);
    expect(aside().classList).toContain('drawer-open');
    expect(document.activeElement).toBe(closeButton());
  });

  it('Esc закрывает открытый drawer', async () => {
    await setOpen(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('Esc при закрытом drawer ничего не эмитит', () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closed).not.toHaveBeenCalled();
  });

  it('крестик эмитит closed и имеет зону нажатия 36x36', () => {
    expect(closeButton().classList).toContain('w-9');
    expect(closeButton().classList).toContain('h-9');
    closeButton().click();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('клик по затемнению закрывает drawer', async () => {
    await setOpen(true);
    (fixture.nativeElement.querySelector('div.fixed.inset-0') as HTMLElement).click();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('активная ссылка получает aria-current="page", неактивная — нет', async () => {
    const link = fixture.nativeElement.querySelector('nav a') as HTMLAnchorElement;
    expect(link.getAttribute('aria-current')).toBeNull();
    await TestBed.inject(Router).navigateByUrl('/category');
    fixture.detectChanges();
    expect(link.getAttribute('aria-current')).toBe('page');
  });

  it('декоративные svg скрыты от скринридера', () => {
    const svgs = Array.from(fixture.nativeElement.querySelectorAll('svg')) as SVGElement[];
    expect(svgs.length).toBeGreaterThan(0);
    expect(svgs.every((s) => s.getAttribute('aria-hidden') === 'true')).toBe(true);
  });
});
