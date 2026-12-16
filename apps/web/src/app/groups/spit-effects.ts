import { signal } from '@angular/core';

export const scenes = [
  { level: 1, light: '#ff913d', sky: '#50201a', steel: '#e9e6ea' },
  { level: 10, light: '#ff6133', sky: '#892633', steel: '#ef9359' },
  { level: 50, light: '#ff89bc', sky: '#70195a', steel: '#ffc4bd' },
  { level: 100, light: '#ab95ff', sky: '#3b2175', steel: '#cab6ff' },
  { level: 200, light: '#54ffe9', sky: '#104669', steel: '#bcffff' },
  { level: 250, light: '#ffcf52', sky: '#62216d', steel: '#ffbd34' },
  { level: 500, light: '#ff685e', sky: '#4c102c', steel: '#ff8062' },
  { level: 1000, light: '#b3faff', sky: '#362c96', steel: '#fff1b2' },
];

export function spitScene(level: number) {
  const tier = scenes.reduce((best, scene, i) => level >= scene.level ? i : best, 0);
  return { ...scenes[tier]!, tier, next: scenes[tier + 1]?.level };
}

// One transient with damped wooden resonances. No samples, timers or network.
export function woodHit(rate: number) {
  const samples = new Float32Array(Math.ceil(rate * 0.112));
  let seed = 17, low = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    seed = (1664525 * seed + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    low += (noise - low) * 0.46;
    const phase = 2 * Math.PI * (t + 0.0007 * (1 - Math.exp(-t * 200)));
    samples[i] = Math.min(1, t * 2200) * Math.min(1, (0.112 - t) * 200) * (
      0.39 * Math.sin(phase * 215) * Math.exp(-52 * t) +
      0.24 * Math.sin(phase * 448) * Math.exp(-75 * t) +
      0.16 * Math.sin(phase * 1074) * Math.exp(-118 * t) +
      0.42 * low * Math.exp(-135 * t)
    );
  }
  return samples;
}

export class SliceSound {
  readonly enabled = signal(true);
  private context?: AudioContext;
  private buffer?: AudioBuffer;
  constructor() {
    try { this.enabled.set(localStorage.getItem('kb.cut.sound') !== 'off'); } catch {}
  }
  toggle() {
    this.enabled.update(v => !v);
    try { localStorage.setItem('kb.cut.sound', this.enabled() ? 'on' : 'off'); } catch {}
    if (this.enabled()) this.play();
  }
  play() {
    if (!this.enabled() || typeof AudioContext === 'undefined') return;
    try {
      const ctx = this.context ??= new AudioContext({ latencyHint: 'interactive' });
      if (ctx.state !== 'running') void ctx.resume().catch(() => {});
      if (!this.buffer) {
        const data = woodHit(ctx.sampleRate);
        this.buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
        this.buffer.getChannelData(0).set(data);
      }
      const hit = ctx.createBufferSource();
      hit.buffer = this.buffer;
      hit.playbackRate.value = 0.94 + Math.random() * 0.12;
      hit.connect(ctx.destination);
      hit.start();
    } catch { /* Gameplay stays available without audio output. */ }
  }
  dispose() {
    void this.context?.close().catch(() => {});
  }
}
