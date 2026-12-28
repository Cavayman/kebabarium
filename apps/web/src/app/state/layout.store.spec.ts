import { TestBed } from '@angular/core/testing';
import { LayoutStore } from './layout.store';

describe('LayoutStore', () => {
  it('starts with a clear map and never stacks cards', () => {
    window.matchMedia = ((q: string) => ({ matches: false, media: q })) as never;
    const s = TestBed.inject(LayoutStore);
    expect(s.section()).toBeNull();
    s.open('lb');
    s.open('chat');
    expect(s.isOpen('lb')).toBe(false);
    expect(s.isOpen('chat')).toBe(true);
    s.collapse('lb'); // not the one on screen
    expect(s.section()).toBe('chat');
    s.collapse('chat');
    expect(s.section()).toBeNull();
  });
});
