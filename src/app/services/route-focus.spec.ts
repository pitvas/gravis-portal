import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, RouterOutlet, provideRouter } from '@angular/router';
import { provideRouteFocus } from './route-focus';

@Component({ selector: 'app-with-h1', template: '<h1>Page</h1><button>b</button>' })
class WithH1 {}
@Component({ selector: 'app-no-h1', template: '<p>No heading</p>' })
class NoH1 {}
@Component({
  selector: 'app-host',
  imports: [RouterOutlet],
  template: '<main><router-outlet /></main>',
})
class Host {}

describe('provideRouteFocus', () => {
  let router: Router;

  async function setup(): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'a', component: WithH1 },
          { path: 'b', component: WithH1 },
          { path: 'plain', component: NoH1 },
        ]),
        provideRouteFocus(),
      ],
    });
    const fixture = TestBed.createComponent(Host);
    router = TestBed.inject(Router);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function go(url: string): Promise<void> {
    await router.navigateByUrl(url);
    TestBed.tick();
  }

  it('первая навигация не трогает фокус', async () => {
    await setup();
    await go('/a');
    expect(document.activeElement).toBe(document.body);
  });

  it('последующая навигация переносит фокус на h1 (tabindex=-1)', async () => {
    await setup();
    await go('/a');
    await go('/b');
    const h1 = document.querySelector('main h1') as HTMLElement;
    expect(document.activeElement).toBe(h1);
    expect(h1.getAttribute('tabindex')).toBe('-1');
  });

  it('без h1 фокус уходит на main', async () => {
    await setup();
    await go('/a');
    await go('/plain');
    const main = document.querySelector('main') as HTMLElement;
    expect(document.activeElement).toBe(main);
    expect(main.getAttribute('tabindex')).toBe('-1');
  });

  it('смена только query-параметров фокус не трогает', async () => {
    await setup();
    await go('/a');
    await go('/b');
    (document.querySelector('button') as HTMLElement | null)?.focus();
    const before = document.activeElement;
    await go('/b?x=1');
    expect(document.activeElement).toBe(before);
  });
});
