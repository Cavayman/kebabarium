import { computed, Injectable, signal } from '@angular/core';

export const profiles = {
  eco: { segments: 6, portrait: 12, fps: 15, ratio: 1, pixels: 1_200_000 },
  normal: { segments: 9, portrait: 24, fps: 30, ratio: 1.35, pixels: 2_400_000 },
  ultra: { segments: 15, portrait: 32, fps: 60, ratio: 2, pixels: 4_000_000 },
};
export type Quality = keyof typeof profiles;
export const modes = Object.keys(profiles) as Quality[];
const key = 'kb.graphics.v1';

export function zoomMagic(zoom:number) {
  const k = Math.min(1, Math.max(0,(zoom-12.8)/2.2));
  return k*k*(3-2*k);
}

export function pixelRatio(q:Quality,width:number,height:number,portrait=false) {
  const profile = profiles[q];
  const cap = portrait && q==='normal' ? 2 : profile.ratio;
  return Math.min(devicePixelRatio,cap,Math.sqrt(profile.pixels / Math.max(1,width*height)));
}

@Injectable({providedIn:'root'})
export class Graphics {
  readonly quality = signal<Quality>('normal');
  readonly magic = signal(80);
  readonly monitor = signal(false);
  readonly settings = computed(()=>({quality:this.quality(),magic:this.magic()}));
  // Incremented by actual render passes. Never write Angular signals per frame.
  readonly frames = { wraps:0, ninjas:0, portrait:0 };
  readonly rates = signal({browser:0, wraps:0, ninjas:0, portrait:0});
  constructor() {
    try {
      const saved=JSON.parse(localStorage.getItem(key) ?? 'null');
      if(modes.includes(saved?.quality)) this.quality.set(saved.quality);
      if(Number.isFinite(saved?.magic)) this.setMagic(saved.magic);
    } catch { /* Private browsing or outdated settings. */ }
  }
  setMagic(value:number) {
    if(Number.isFinite(value)) this.magic.set(Math.max(0, Math.min(100, Math.round(value))));
  }
  save() {
    try { localStorage.setItem(key, JSON.stringify(this.settings())); } catch { /* session only */ }
  }
}
