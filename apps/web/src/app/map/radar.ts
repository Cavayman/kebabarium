import type { LngLat, MapProvider } from './map-provider';
import type { NearItem } from '@kebabarium/shared';

type Match = Pick<NearItem,'id' | 'lat' | 'lng' | 'distanceM' | 'score'>;

// Static SVG only. Scores and translated labels stay in text nodes.
const scout = `<svg class="sniffer" viewBox="0 0 64 64" aria-hidden="true">
  <circle cx="32" cy="33" r="29" fill="#1d1614" stroke="#ffbc69" stroke-width="2"/>
  <circle cx="32" cy="32" r="25" fill="#ff821c"/>
  <path d="M10 33A23 23 0 0 1 54 24Q33 15 10 33" fill="#ffb347"/>
  <g fill="#27170f" class="eyes">
    <ellipse cx="22" cy="28" rx="3.3" ry="5.4"/><ellipse cx="42" cy="28" rx="3.3" ry="5.4"/>
  </g>
  <g stroke="#2c190e" stroke-linecap="round" stroke-width="3" fill="none">
    <path class="happy" d="M17 29q5-8 10 0m10 0q5-8 10 0"/>
    <path class="sad" d="M24 45q8-9 16 0"/>
  </g>
  <g class="mouth">
    <path d="M19 37Q32 40 45 37C42 54 22 54 19 37" fill="#411f1c"/>
    <path d="M30 43q6-2 12 0v6a6 6 0 0 1-12 0" fill="#ff5863"/>
    <path d="M36 44v5" stroke="#bc293e" stroke-width="1.6"/>
  </g>
  <path d="M15 21Q21 11 32 11" fill="none" stroke="#ffe0a4" stroke-width="3" stroke-linecap="round"/>
</svg>`;

/**
 * Nearby radar: orange disc of the search radius, rotating sweep, expanding rings and a "you" dot.
 * HTML overlay that re-measures on every camera move, so it always matches the real radius.
 */
export class Radar {
  private root: HTMLElement | null = null;
  private center: LngLat | null = null;
  private km = 1;
  private off?: () => void;
  private hits: { item: Match; el: HTMLElement }[] = [];
  private cleanup?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly map: MapProvider,
    private readonly host: HTMLElement,
    private readonly projectHit: (item: Match) => { x: number; y: number } = item => map.project(item),
  ) {}

  show(center: LngLat, km: number): void {
    this.hide();
    this.center = center;
    this.km = km;
    const root = document.createElement('div');
    root.className = 'radar';
    root.innerHTML = `<div class="radar-plane">
        <div class="radar-disc radar-area"></div>
        <div class="radar-disc radar-sweep"></div>
        <div class="radar-disc radar-ring"></div><div class="radar-disc radar-ring r2"></div><div class="radar-disc radar-ring r3"></div>
      </div><div class="radar-me"></div>
      <div class="radar-scout">${scout}<i></i><i></i><i></i></div>`;
    this.host.appendChild(root);
    this.root = root;
    this.off = this.map.onMove(() => this.scheduleLayout());
    this.layout();
  }

  setRadius(km: number): void {
    this.km = km;
    this.root?.classList.remove('done');
    this.layout();
  }

  reveal(items: Match[]): void {
    const root = this.root;
    if (!root) return;
    this.clearHits();
    root.classList.toggle('empty', !items.length);
    root.classList.add('found');
    for (const item of items.slice(0, 6)) {
      const el = document.createElement('div');
      el.className = 'radar-hit';
      const score = document.createElement('b');
      score.textContent = item.score == null ? '✦' : '★ ' + item.score.toFixed(1);
      score.style.animationDelay = Math.round(420 * Math.min(1, item.distanceM / (this.km * 1000))) + 'ms';
      el.appendChild(score);
      root.appendChild(el);
      this.hits.push({ item, el });
    }
    this.layout();
  }

  private clearHits(): void {
    clearTimeout(this.cleanup);
    this.hits.forEach(hit => hit.el.remove());
    this.hits = [];
  }

  finish(): void {
    this.root?.classList.add('done');
    // Keep the last score pops visible briefly, then release the overlay and camera listener.
    clearTimeout(this.cleanup);
    this.cleanup = setTimeout(() => this.hide(), 1100);
  }

  hide(): void {
    this.clearHits();
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.off?.();
    this.off = undefined;
    this.root?.remove();
    this.root = null;
  }

  private frame = 0;
  /** Camera events can fire several times per frame: re-measure at most once per frame. */
  private scheduleLayout(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.layout();
    });
  }

  private layout(): void {
    if (!this.root || !this.center) return;
    const { x, y } = this.map.project(this.center);
    for (const {item,el} of this.hits) {
      const at = this.projectHit(item);
      el.style.transform = `translate(${at.x-x}px,${at.y-y}px)`;
    }
    const d = Math.round(2 * this.map.metersToPixels(this.km * 1000, this.center));
    this.root.style.transform = `translate(${x}px, ${y}px)`;
    const plane = this.root.querySelector<HTMLElement>('.radar-plane')!;
    // Cap the backing surface when zooming deep into a large search area.
    const size = Math.min(1024,d);
    plane.style.transform = `perspective(${Math.max(900,d)}px) rotateX(${this.map.pitch()}deg) scale(${d / (size || 1)})`;
    if (plane.dataset['size'] === String(size)) return;
    plane.dataset['size'] = String(size);
    this.root.querySelectorAll<HTMLElement>('.radar-disc').forEach((el) => {
      el.style.width = `${size}px`;
      el.style.height = `${size}px`;
    });
  }
}
