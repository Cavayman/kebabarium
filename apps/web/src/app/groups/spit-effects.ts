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

// A single chopping transient: hollow body, grain noise and tiny splinter cracks.
export function woodHit(rate: number) {
  const samples = new Float32Array(Math.ceil(rate * 0.112));
  let seed = 89, low = 0, mid = 0, crack = 0;
  const random = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
  const pole = (hz: number) => 1 - Math.exp(-2 * Math.PI * hz / rate);
  const body = pole(680), edge = pole(3800), decay = Math.exp(-680 / rate);
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    const noise = random() * 2 - 1;
    low += (noise - low) * body;
    mid += (noise - mid) * edge;
    crack *= decay;
    if (t < .055 && random() < 290 / rate) crack = .45 + .55 * random();
    const phase = 2 * Math.PI * (t + .0019 * (1 - Math.exp(-t * 145)));
    const thud = .42 * Math.sin(phase * 145) + .23 * Math.sin(phase * 317)
      + .12 * Math.sin(phase * 734);
    const grain = low * .78 + (mid - low) * (.35 + crack * 1.35);
    const envelope = Math.min(1, t * 3200, (.112 - t) * 130);
    samples[i] = envelope * .84 * Math.tanh(thud * Math.exp(-49*t) + grain * Math.exp(-28*t));
  }
  return samples;
}

// One continuous take. The last knock starts 4 ms into the second section.
const chopping = 2.93;
const foldMs = 460;
let bank: Promise<ArrayBuffer> | undefined;
function loadBank() {
  return bank ??= fetch('/audio/cut-v1.wav').then(response => {
    if (!response.ok) throw new Error('Missing grill recording');
    return response.arrayBuffer();
  }).catch(error => { bank = undefined; throw error; });
}

export class SliceSound {
  readonly enabled = signal(true);
  private context?: AudioContext;
  private buffer?: AudioBuffer;
  private sample?: ArrayBuffer;
  private decoded?: AudioBuffer;
  private source?: AudioBufferSourceNode;
  private idle?: ReturnType<typeof setTimeout>;
  private fold?: ReturnType<typeof setTimeout>;
  private fallback?: ReturnType<typeof setTimeout>;
  private pending?: () => void;
  private folding = false;

  constructor() {
    try { this.enabled.set(localStorage.getItem('kb.cut.sound') !== 'off'); } catch {}
    this.preload();
  }
  private preload() {
    if (typeof AudioContext !== 'undefined' && this.enabled() && !this.sample)
      void loadBank().then(data => this.sample = data).catch(() => {});
  }
  toggle() {
    this.enabled.update(v => !v);
    try { localStorage.setItem('kb.cut.sound', this.enabled() ? 'on' : 'off'); } catch {}
    this.cancelWrap();
    this.preload();
  }
  private stop() {
    clearTimeout(this.idle);
    clearTimeout(this.fold);
    this.source?.stop();
    this.source = undefined;
  }
  cancelWrap() {
    this.stop();
    clearTimeout(this.fallback);
    this.pending = undefined;
    this.folding = false;
  }
  // A burst of taps extends the same recording instead of stacking copies.
  play(held = false) {
    if (!this.enabled() || this.folding || typeof AudioContext === 'undefined') return;
    try {
      const ctx = this.context ??= new AudioContext({ latencyHint: 'interactive' });
      if (ctx.state !== 'running') void ctx.resume().catch(() => {});
      if (this.sample && !this.decoded) {
        const pcm = new DataView(this.sample, 44);
        if (pcm.byteLength !== 291060 || new DataView(this.sample).getUint32(0) !== 0x52494646)
          throw new Error('Invalid grill recording');
        this.decoded = ctx.createBuffer(1, pcm.byteLength / 2, 44100);
        const channel = this.decoded.getChannelData(0);
        for (let i = 0; i < channel.length; i++) channel[i] = pcm.getInt16(i * 2, true) / 32768;
      }
      if (this.decoded) {
        if (!this.source) {
          const take = ctx.createBufferSource();
          take.buffer = this.decoded;
          take.connect(ctx.destination);
          take.start(0, 0, chopping);
          this.source = take;
          this.fold = setTimeout(() => this.beginFold(), chopping * 1000 - foldMs);
        }
        clearTimeout(this.idle);
        this.idle = setTimeout(() => {
          if (!this.folding) this.beginFold(true);
        }, held ? 425 : 240);
        return;
      }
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
  wrap(serve: () => void) {
    if (this.folding) return;
    if (!this.source) return serve();
    this.pending ??= serve;
  }
  private beginFold(early = false) {
    if (!this.pending || document.hidden) return this.cancelWrap();
    if (early) this.stop();
    this.folding = true;
    this.pending();
    this.pending = undefined;
    // Reduced motion disables animationend. Keep the audio cue in that case.
    this.fallback = setTimeout(() => this.finish(), foldMs + 80);
  }
  finish() {
    if (!this.folding) return;
    this.cancelWrap();
    if (!this.enabled() || !this.context || !this.decoded || document.hidden) return;
    const knock = this.context.createBufferSource();
    knock.buffer = this.decoded;
    knock.connect(this.context.destination);
    knock.start(0, chopping);
  }
  dispose() {
    this.cancelWrap();
    void this.context?.close().catch(() => {});
  }
}
