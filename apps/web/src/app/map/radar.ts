import type { LngLat, MapProvider } from './map-provider';
import type { NearItem } from '@kebabarium/shared';
import { ratingLabel } from '../place/rating';

type Match = Pick<NearItem,'id' | 'lat' | 'lng' | 'distanceM'> & Partial<Pick<NearItem,'googleRating' | 'googleRatingCount' | 'ourScore' | 'ourCount'>>;

const scout = '<img class="sniffer" src="/ninja.svg" alt="" /><span class="signal"></span>';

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
      </div><div class="radar-me"></div><div class="radar-seal" aria-hidden="true"></div>
      <div class="radar-scout">${scout}<i></i><i></i><i></i></div>`;
    this.host.appendChild(root);
    this.root = root;
    this.off = this.map.onMove(() => this.scheduleLayout());
    this.layout();
  }

  setRadius(km: number): void {
    this.km = km;
    this.clearHits();
    this.root?.classList.remove('done','found','empty');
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
      score.textContent = '★ ' + ratingLabel(item, document.documentElement.lang || 'uk');
      if (score.textContent === '★ ') score.textContent = '✦';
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
      // Keep the centre fixed while WebKit animates rotation and the map changes size.
      el.style.left = el.style.top = `${-size / 2}px`;
    });
  }
}
