import { TestBed } from '@angular/core/testing';
import type { PlaceSummary } from '@kebabarium/shared';
import { vi } from 'vitest';
import { provideTestI18n } from '../core/testing';
import { drawPlace, SlotsComponent } from './slots.component';

const a = { id: 1, status: 'open' } as PlaceSummary;
const b = { id: 2, status: 'open' } as PlaceSummary;
const closed = { id: 3, status: 'dead' } as PlaceSummary;

describe('Kebab slots', () => {
  it('skips closed places and allows a sole open place to repeat', () => {
    expect(drawPlace([])).toBeUndefined();
    expect(drawPlace([closed])).toBeUndefined();
    expect(drawPlace([closed, a], a.id)).toBe(a);
    expect(drawPlace([a, b, closed], a.id)).toBe(b);
  });

  it('locks the lever until all reels match and rotates winners', () => {
    TestBed.configureTestingModule({ providers: [provideTestI18n()] });
    const fixture = TestBed.createComponent(SlotsComponent);
    fixture.componentRef.setInput('places', [a, b]);
    const slots = fixture.componentInstance;
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    try {
      slots.spin();
      const strips = slots.reels();
      slots.spin();
      expect(slots.reels()).toBe(strips);
      expect(slots.winner()).toBeNull();
      vi.advanceTimersByTime(1900);
      const first = slots.winner();
      expect([a, b]).toContain(first);
      expect(slots.reels()).toEqual(Array(3).fill([strips[0]!.at(-1)]));
      expect(slots.mission()).toBe('slots.missions.' + strips[0]!.at(-1));
      slots.spin();
      vi.advanceTimersByTime(1900);
      expect(slots.winner()).toBe(first === a ? b : a);
    } finally {
      fixture.destroy();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('can land three ninjas without scrolling in reduced motion mode', () => {
    TestBed.configureTestingModule({ providers: [provideTestI18n()] });
    const fixture = TestBed.createComponent(SlotsComponent);
    fixture.componentRef.setInput('places', [a]);
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const random = vi.spyOn(Math, 'random').mockReturnValue(.99);
    try {
      const slots = fixture.componentInstance;
      slots.spin();
      vi.advanceTimersByTime(0);
      expect(slots.winner()).toBe(a);
      expect(slots.reels()).toEqual([['ninja'], ['ninja'], ['ninja']]);
      expect(slots.mission()).toBe('slots.missions.ninja');
    } finally {
      random.mockRestore();
      fixture.destroy();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});
