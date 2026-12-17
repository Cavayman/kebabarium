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

it('pins unlocked scenes per player and follows level-ups in auto mode', () => {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideTestI18n()],
  });
  vi.spyOn(TestBed.inject(ConfigStore), 'load').mockResolvedValue();
  const fixture = TestBed.createComponent(CutPage);
  const c = fixture.componentInstance;
  const p = { id: 9991, name: 'Chef', guest: 0, items: [], skin: 0, revision: 0, cuts: 10 * 249 ** 2 };
  c.player.set(p);
  c.loading.set(false);
  fixture.detectChanges();
  const el: HTMLElement = fixture.nativeElement;
  const picker = el.querySelector('select')!;
  expect(picker.value).toBe('-1');
  expect(picker.options[7]!.disabled).toBe(true);
  expect(c.scene().level).toBe(250);
  picker.value = '2';
  picker.dispatchEvent(new Event('change'));
  fixture.detectChanges();
  expect(localStorage.getItem('kb.scene.9991')).toBe('2');
  expect(el.querySelector('.play')?.getAttribute('data-tier')).toBe('2');
  c.chooseScene(7);
  expect(c.scene().level).toBe(50);
  c.player.set({ ...p, id: 9992 });
  expect(c.scene().level).toBe(250);
  c.player.set({ ...p, cuts: 10 * 499 ** 2 });
  expect(c.scene().level).toBe(50);
  c.chooseScene(-1);
  expect(c.scene().level).toBe(500);
  c.streak.set(320);
  fixture.detectChanges();
  expect(c.heat()).toBe(25);
  expect(c.nextStage()).toBe(0);
  expect(el.querySelector('.levels .current')?.textContent).toContain('×25');
  expect(el.querySelectorAll('.products button')).toHaveLength(11);
  expect(el.querySelectorAll('.lore')).toHaveLength(11);
  c.player.set({ ...p, lava: 2, kitsune: 3, solar: 2, auto: 2, line: 1 });
  fixture.detectChanges();
  expect(c.baseRate()).toBe(24);
  expect(c.strength()).toBe(9);
  expect(el.querySelectorAll('.fox g')).toHaveLength(3);
  expect(el.querySelectorAll('.star')).toHaveLength(2);
  expect(el.querySelector('.furnace')).not.toBeNull();
  expect(el.querySelector('[data-kind=kitsune]')?.textContent).toContain('Кіцуне');
  localStorage.removeItem('kb.scene.9991');
  fixture.destroy();
});
