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
  readonly panelOpen=signal(false);
  readonly quality = signal<Quality>('ultra');
  readonly automatic = signal(true);
  readonly magic = signal(100);
  private slow = 0;
  readonly monitor = signal(false);
  readonly settings = computed(()=>({quality:this.quality(),magic:this.magic()}));
  // Incremented by actual render passes. Never write Angular signals per frame.
  readonly frames = { grill:0, wraps:0, ninjas:0, portrait:0 };
  readonly rates = signal({browser:0, wraps:0, ninjas:0, portrait:0});
  constructor() {
    try {
      const saved=JSON.parse(localStorage.getItem(key) ?? 'null');
      if(modes.includes(saved?.quality) && saved.automatic !== true) {
        this.automatic.set(false);
        this.quality.set(saved.quality);
      }
      if(Number.isFinite(saved?.magic)) this.setMagic(saved.magic);
    } catch { /* Private browsing or outdated settings. */ }
  }
  private watchers = 0;
  private stopSampling?: () => void;
  private release() {
    if (--this.watchers === 0) this.stopSampling?.();
  }
  // The standalone grill and map share one frame clock when both are mounted.
  watchFrames() {
      const monitor = this.monitor();
      const adaptive = this.automatic() && this.quality() !== 'eco';
      if ((!monitor && !adaptive) || typeof requestAnimationFrame !== 'function') return;
      this.watchers++;
      if (this.watchers > 1) return () => this.release();
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
      let start=performance.now(), n=0, previous={...this.frames}, frame=0;
      const reset=()=>{start=performance.now(); n=0; previous={...this.frames};};
      const sample=(now:number)=>{
        n++;
        if(now-start>=1000){
          const rate=(count:number)=>Math.round(count*1000/(now-start));
          const f=this.frames;
          if (this.automatic()) this.sample(rate(n), !document.hidden && !reduced?.matches &&
            (f.ninjas > previous.ninjas || f.wraps > previous.wraps || f.grill > previous.grill));
          if (this.monitor()) this.rates.set({browser:rate(n),wraps:rate(f.wraps-previous.wraps),
            ninjas:rate(f.ninjas-previous.ninjas),portrait:rate(f.portrait-previous.portrait)});
          reset();
          start=now;
        }
        frame=requestAnimationFrame(sample);
      };
      const visibility = () => { reset(); this.sample(0,false); };
      document.addEventListener('visibilitychange',visibility);
      frame=requestAnimationFrame(sample);
      this.stopSampling = () => {
        cancelAnimationFrame(frame);
        document.removeEventListener('visibilitychange',visibility);
        this.sample(0,false);
      };
      return () => this.release();
  }
  setMagic(value:number) {
    if(Number.isFinite(value)) this.magic.set(Math.max(0, Math.min(100, Math.round(value))));
  }
  select(quality: Quality | 'auto') {
    this.slow = 0;
    this.automatic.set(quality === 'auto');
    this.quality.set(quality === 'auto' ? 'ultra' : quality);
    this.save();
  }
  // Only react to sustained slow rendering, not idle layers or tab switches.
  sample(browserFps: number, active: boolean) {
    const quality = this.quality();
    const limit = quality === 'ultra' ? 27 : 19;
    if (!this.automatic() || !active || quality === 'eco' || browserFps >= limit) {
      this.slow = 0;
      return;
    }
    if (++this.slow >= 4) {
      this.slow = 0;
      this.quality.set(quality === 'ultra' ? 'normal' : 'eco');
    }
  }
  save() {
    try { localStorage.setItem(key, JSON.stringify({...this.settings(), automatic:this.automatic()})); } catch { /* session only */ }
  }
}
