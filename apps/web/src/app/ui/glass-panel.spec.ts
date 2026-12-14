import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LayoutStore } from '../state/layout.store';
import { GlassPanelComponent } from './glass-panel.component';

@Component({
  imports: [GlassPanelComponent],
  template: `<div style="position: relative; width: 1200px; height: 800px"><kb-glass-panel panelId="feed" icon="chat" title="Feed">body</kb-glass-panel></div>`,
})
class Host {}

const ptr = (type: string, x: number, y: number) => Object.assign(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }), { pointerId: 1 });

describe('GlassPanel resize', () => {
  beforeEach(() => {
    localStorage.clear();
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
  });

  it('a corner grip resizes the panel and the size is remembered', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const panel = f.nativeElement.querySelector('kb-glass-panel') as HTMLElement;
    panel.getBoundingClientRect = () => ({ left: 100, top: 100, width: 330, height: 380, right: 430, bottom: 480, x: 100, y: 100, toJSON() {} }) as DOMRect;
    const grip = panel.querySelector('[data-resize="se"]') as HTMLElement;
    expect(grip).not.toBeNull();
    grip.dispatchEvent(ptr('pointerdown', 430, 480));
    grip.dispatchEvent(ptr('pointermove', 530, 680));
    grip.dispatchEvent(ptr('pointerup', 530, 680));
    f.detectChanges();
    const layout = TestBed.inject(LayoutStore);
    expect(layout.size('feed')).toEqual({ w: 430, h: 580 });
    expect(panel.style.width).toBe('430px');
    expect(panel.style.height).toBe('580px');
    // pinned where it was, so it grows right and down instead of jumping
    expect(layout.position('feed')).not.toBeNull();
  });

  it('dragging the left edge widens the panel to the left, keeping its right edge', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const panel = f.nativeElement.querySelector('kb-glass-panel') as HTMLElement;
    panel.getBoundingClientRect = () => ({ left: 600, top: 300, width: 330, height: 380, right: 930, bottom: 680, x: 600, y: 300, toJSON() {} }) as DOMRect;
    const edge = panel.querySelector('[data-resize="w"]') as HTMLElement;
    edge.dispatchEvent(ptr('pointerdown', 600, 400));
    edge.dispatchEvent(ptr('pointermove', 450, 420));
    edge.dispatchEvent(ptr('pointerup', 450, 420));
    const layout = TestBed.inject(LayoutStore);
    expect(layout.size('feed')).toEqual({ w: 480, h: 380 });
    expect(layout.position('feed')).toEqual({ x: 450, y: 300 });
  });

  it('dragging the top edge makes the panel taller upwards', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const panel = f.nativeElement.querySelector('kb-glass-panel') as HTMLElement;
    panel.getBoundingClientRect = () => ({ left: 600, top: 300, width: 330, height: 380, right: 930, bottom: 680, x: 600, y: 300, toJSON() {} }) as DOMRect;
    const edge = panel.querySelector('[data-resize="n"]') as HTMLElement;
    edge.dispatchEvent(ptr('pointerdown', 700, 300));
    edge.dispatchEvent(ptr('pointermove', 700, 100));
    edge.dispatchEvent(ptr('pointerup', 700, 100));
    const layout = TestBed.inject(LayoutStore);
    expect(layout.size('feed')).toEqual({ w: 330, h: 580 });
    expect(layout.position('feed')).toEqual({ x: 600, y: 100 });
  });

  it('never shrinks a panel below a usable size', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const panel = f.nativeElement.querySelector('kb-glass-panel') as HTMLElement;
    panel.getBoundingClientRect = () => ({ left: 100, top: 100, width: 330, height: 380, right: 430, bottom: 480, x: 100, y: 100, toJSON() {} }) as DOMRect;
    const grip = panel.querySelector('[data-resize="se"]') as HTMLElement;
    grip.dispatchEvent(ptr('pointerdown', 430, 480));
    grip.dispatchEvent(ptr('pointermove', 0, 0));
    grip.dispatchEvent(ptr('pointerup', 0, 0));
    expect(TestBed.inject(LayoutStore).size('feed')).toEqual({ w: 240, h: 180 });
  });
});
