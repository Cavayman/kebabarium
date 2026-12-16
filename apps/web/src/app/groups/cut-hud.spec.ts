import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTestI18n } from '../core/testing';
import { ConfigStore } from '../core/config.store';
import { CutPage } from './cut.page';

it('tracks live points, available money and level progress beside the grill', () => {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideTestI18n()],
  });
  vi.spyOn(TestBed.inject(ConfigStore), 'load').mockResolvedValue();
  const fixture = TestBed.createComponent(CutPage);
  const c = fixture.componentInstance;
  c.player.set({ id: 31, name: 'Chef', guest: 0, items: [], skin: 0, revision: 0, cuts: 9, wages: 3 });
  c.loading.set(false);
  fixture.detectChanges();
  const el: HTMLElement = fixture.nativeElement;
  const hud = el.querySelector('.play .hud')!;
  expect(el.querySelector('.stats')).toBeNull();
  expect(hud.querySelector('.points')?.textContent).toContain('9');
  expect(hud.querySelector('.wallet')?.textContent).toContain('6');
  expect(hud.querySelector('.xp i')?.getAttribute('style')).toContain('scaleX(0.9)');
  c.extra.set(1);
  fixture.detectChanges();
  expect(hud.querySelector('.rank')?.textContent).toContain('2');
  expect(hud.querySelector('.xp')?.getAttribute('aria-valuemax')).toBe('40');
  expect(hud.querySelector('.xp i')?.getAttribute('style')).toContain('scaleX(0)');
  expect(hud.querySelector('.wallet')?.textContent).toContain('7');
  c.extra.set(0);
  fixture.destroy();
});
