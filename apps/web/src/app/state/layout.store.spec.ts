import { TestBed } from '@angular/core/testing';
import { LayoutStore } from './layout.store';

function setWidth(px: number) {
  window.matchMedia = ((q: string) => ({
    matches: px <= Number(q.match(/max-width:\s*(\d+)px/)?.[1]),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

describe('LayoutStore', () => {
  beforeEach(() => localStorage.clear());

  it('remembers dragged positions and resets them', () => {
    setWidth(1280);
    const s = TestBed.inject(LayoutStore);
    s.savePosition('lb', { x: 300, y: 200 });
    expect(TestBed.runInInjectionContext(() => new LayoutStore()).position('lb')).toEqual({ x: 300, y: 200 });
    expect(s.hasCustomLayout()).toBe(true);
    s.reset();
    expect(s.position('lb')).toBeNull();
    expect(s.hasCustomLayout()).toBe(false);
    expect(localStorage.getItem('kb.pos.lb')).toBeNull();
  });

  it('remembers resized panels and resets the size with the layout', () => {
    setWidth(1280);
    const s = TestBed.inject(LayoutStore);
    expect(s.size('feed')).toBeNull();
    s.saveSize('feed', { w: 420, h: 560 });
    expect(TestBed.runInInjectionContext(() => new LayoutStore()).size('feed')).toEqual({ w: 420, h: 560 });
    expect(s.hasCustomLayout()).toBe(true);
    s.reset();
    expect(s.size('feed')).toBeNull();
    expect(localStorage.getItem('kb.size.feed')).toBeNull();
    expect(s.hasCustomLayout()).toBe(false);
  });

  it('ignores sizes on phones, where panels are bottom sheets', () => {
    setWidth(1280);
    TestBed.inject(LayoutStore).saveSize('feed', { w: 420, h: 560 });
    setWidth(375);
    expect(TestBed.runInInjectionContext(() => new LayoutStore()).size('feed')).toBeNull();
  });

  it('starts with panels collapsed on phones and opens one sheet at a time', () => {
    setWidth(375);
    const s = TestBed.inject(LayoutStore);
    expect(s.isOpen('lb')).toBe(false);
    expect(s.isOpen('feed')).toBe(false);
    s.open('lb');
    s.open('feed');
    expect(s.isOpen('feed')).toBe(true);
    expect(s.isOpen('lb')).toBe(false);
  });

  it('keeps the map clear on narrow tablets', () => {
    setWidth(768);
    expect(TestBed.inject(LayoutStore).collapsedPills()).toEqual(['lb','feed','chat']);
  });

  it('lets friends and the grill coexist on desktop and share a single sheet on phones', () => {
    setWidth(1280);
    const s = TestBed.inject(LayoutStore);
    s.open('groups');
    s.open('cut');
    expect(s.isOpen('groups')).toBe(true);
    expect(s.front()).toBe('cut');
    s.collapse('groups');
    expect(s.isOpen('cut')).toBe(true);
    setWidth(390);
    const phone = TestBed.runInInjectionContext(() => new LayoutStore());
    phone.open('groups');
    phone.open('cut');
    expect(phone.isOpen('groups')).toBe(false);
    expect(phone.isOpen('cut')).toBe(true);
  });

  it('starts with the top list on wide screens; chat takes its place only when asked', () => {
    setWidth(1280);
    const match = window.matchMedia;
    window.matchMedia = (q) => (q.includes('min-width') ? { ...match(q), matches: true } : match(q));
    const layout = TestBed.inject(LayoutStore);
    expect(layout.isOpen('chat')).toBe(false);
    expect(layout.isOpen('lb')).toBe(true);
    layout.open('chat');
    expect(layout.isOpen('chat')).toBe(true);
    expect(layout.isOpen('lb')).toBe(false);
  });

  it('keeps several windows open on desktop', () => {
    setWidth(1280);
    const s = TestBed.inject(LayoutStore);
    expect(s.isOpen('lb')).toBe(true);
    s.open('near');
    expect(s.isOpen('lb')).toBe(true);
    expect(s.isOpen('near')).toBe(true);
    s.collapse('lb');
    expect(s.isOpen('lb')).toBe(false);
    expect(s.collapsedPills()).toContain('lb');
  });
});
