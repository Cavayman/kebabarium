import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  PendingTasks,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { ratingColor, type City, type PlaceSummary, type RuntimeConfig } from '@kebabarium/shared';
import { dropEmoji } from './emoji-drop';
import { MAP_PROVIDER_FACTORY, type LngLat, type MapProvider } from './map-provider';
import { Radar } from './radar';
import { layoutMarkers, type Marker } from './markers';
import { SPACING_M, spreadPlaces, type PlaceGroup, type Spread } from './spread';

/** Below this on-screen gap between neighbouring columns of a group, a click asks which place was meant. */
const PICK_BELOW_PX = 34;

interface Picker {
  group: PlaceGroup;
  items: PlaceSummary[];
  x: number;
  y: number;
}

interface Label {
  id: number;
  text: string;
  score: string | null;
  x: number;
  y: number;
  dead: boolean;
}

@Component({
  selector: 'kb-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: './map.component.html',
  styleUrl: './map.component.scss',
})
export class MapComponent {
  readonly city = input.required<City>();
  readonly columns = input(false);
  readonly selected = input<number | null>(null);
  readonly markers = signal<Marker[]>([]);
  readonly places = input<PlaceSummary[]>([]);
  readonly dimmed = input<Set<number>>(new Set());
  readonly providerKind = input<RuntimeConfig['mapProvider']>('google');
  readonly config = input<RuntimeConfig | null>(null);
  /** Text used for a dead place that moved: receives the target name. */
  readonly movedLabel = input<(name: string) => string>((n) => `→ ${n}`);
  /** Heading of the list shown when a click lands on several places at one spot. */
  readonly groupLabel = input<(n: number) => string>((n) => `${n}`);
  readonly clusterLabel = input<(n: number) => string>((n) => `${n}`);

  readonly placeClick = output<number>();
  readonly mapClick = output<LngLat>();
  readonly ready = output<void>();
  /** Camera moved (rAF-throttled) — lets the page re-anchor HTML (place card) to the map. */
  readonly moved = output<void>();

  readonly labels = signal<Label[]>([]);
  readonly failed = signal(false);
  readonly picker = signal<Picker | null>(null);
  /** Places with grouped ones moved apart; recomputed when the places change. */
  private spread: Spread = { shown: [], groups: [], groupOf: new Map() };
  private shownById = new Map<number, PlaceSummary>();

  private readonly mapEl = viewChild.required<ElementRef<HTMLElement>>('mapEl');
  private readonly overlayEl = viewChild.required<ElementRef<HTMLElement>>('overlay');
  private readonly factory = inject(MAP_PROVIDER_FACTORY);
  private readonly pending = inject(PendingTasks);
  private provider: MapProvider | null = null;
  private readonly providerReady = signal(false);
  private cityId: number | null = null;
  private frame = 0;
  private bootDone = false;
  private offMove?: () => void;
  radar: Radar | null = null;

  constructor() {
    afterNextRender(() => {
      void this.pending.run(() => this.init());
    });
    effect(() => {
      const places = this.places();
      const dimmedIds = this.dimmed();
      this.columns();
      if (!this.providerReady()) return;
      untracked(() => {
        this.applyPlaces(places, dimmedIds);
        this.refreshLabels();
      });
    });
    effect(() => {
      const columns = this.columns();
      if (!this.providerReady()) return;
      this.picker.set(null);
      this.provider!.setPerspective(columns);
      if (columns && this.bootDone) this.provider!.growColumns();
      this.scheduleLabels();
    });
    effect(() => {
      this.selected();
      if (this.providerReady()) untracked(() => this.refreshLabels());
    });
    effect(() => {
      const c = this.city();
      if (!this.providerReady() || c.id === this.cityId) return;
      this.cityId = c.id;
      void untracked(() => this.flyTo(c.center, c.zoom, 58));
    });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && this.picker.set(null);
    document.addEventListener('keydown', onKey);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('keydown', onKey);
      cancelAnimationFrame(this.frame);
      this.offMove?.();
      this.radar?.hide();
      this.provider?.destroy();
    });
  }

  private async init(): Promise<void> {
    try {
      const p = await this.factory(this.providerKind(), this.config());
      await p.init(this.mapEl().nativeElement, this.city());
      this.provider = p;
      this.cityId = this.city().id;
      p.onPlaceClick((id) => this.columnClicked(id));
      p.onMapClick((c) => {
        this.picker.set(null);
        this.mapClick.emit(c);
      });
      this.offMove = p.onMove(() => this.scheduleLabels());
      this.radar = new Radar(p, this.overlayEl().nativeElement);
      this.providerReady.set(true);
      this.applyPlaces(this.places(), this.dimmed());
      this.refreshLabels();
      this.ready.emit();
    } catch (e) {
      console.error('map init failed', e);
      this.failed.set(true);
    }
  }

  private applyPlaces(places: PlaceSummary[], dimmedIds: Set<number>): void {
    if (!this.columns()) {
      this.shownById.clear();
      this.provider!.setPlaces([]);
      this.picker.set(null);
      return;
    }
    this.spread = spreadPlaces(places);
    this.shownById = new Map(this.spread.shown.map((p) => [p.id, p]));
    this.provider!.setPlaces(this.spread.shown, { dimmedIds, plates: this.spread.groups.map((g) => ({ center: g.center, radiusM: g.plateM })) });
    const open = this.picker();
    if (open) {
      const g = this.spread.groupOf.get(open.group.ids[0]!);
      if (g) this.openPicker(g);
      else this.picker.set(null);
    }
  }

  /** A column of a spot with several places, zoomed out so far that they blur together, asks which one; otherwise opens it. */
  private columnClicked(id: number): void {
    const g = this.spread.groupOf.get(id);
    if (g && this.provider && this.provider.metersToPixels(SPACING_M, g.center) < PICK_BELOW_PX) {
      this.openPicker(g);
      return;
    }
    this.picker.set(null);
    this.placeClick.emit(id);
  }

  activateMarker(m: Marker): void {
    this.picker.set(null);
    if (m.ids.length === 1) return this.choose(m.place.id);
    const zoom = this.mapZoom();
    if (zoom < 16) {
      void this.flyTo(m.place, Math.min(zoom + 2, 16));
    } else {
      this.openPicker({ ids: m.ids, center: m.place, ringM: 0, plateM: 0 });
    }
  }

  private mapZoom(): number {
    return this.provider!.zoom() - (this.providerKind() === 'google' ? 1 : 0);
  }

  private openPicker(group: PlaceGroup): void {
    const byId = new Map(this.places().map((p) => [p.id, p]));
    const items = group.ids.map((id) => byId.get(id)).filter((p): p is PlaceSummary => !!p);
    this.picker.set({ group, items, ...this.pickerAnchor(group) });
  }

  /** Above the group's tallest column, so the list never hides the columns it lists. */
  private pickerAnchor(group: PlaceGroup): { x: number; y: number } {
    const p = this.provider!;
    const { x } = p.project(group.center);
    let y = p.project(group.center).y;
    for (const id of group.ids) {
      const d = this.shownById.get(id);
      if (d) y = Math.min(y, p.project(d).y - p.columnHeightPx(d));
    }
    // Keep all choices reachable even at the top or sides of the screen.
    const { clientWidth: w, clientHeight: h } = this.mapEl().nativeElement;
    const edge = Math.min(152, w / 2);
    return {
      x: Math.min(w - edge, Math.max(edge, x)),
      y: Math.min(h - 74, Math.max(88 + Math.min(h * .46, 44 * group.ids.length + 46), y - 28)),
    };
  }

  choose(id: number): void {
    this.picker.set(null);
    this.placeClick.emit(id);
  }

  color(p: PlaceSummary): string {
    return ratingColor(p.score, p.status === 'dead');
  }

  /** Where a place's column is drawn (grouped places stand apart from their shared spot). */
  private drawn(p: PlaceSummary): PlaceSummary {
    return this.shownById.get(p.id) ?? p;
  }

  /** Container pixel of a place's column base. */
  projectPlace(p: PlaceSummary): { x: number; y: number } | null {
    return this.provider?.project(this.drawn(p)) ?? null;
  }

  /** Grows the columns (called when the boot screen fades out). */
  grow(): void {
    this.bootDone = true;
    if (this.columns()) this.provider?.growColumns();
    else this.scheduleLabels();
  }

  flyTo(c: LngLat, zoom: number, pitch?: number): Promise<void> {
    return this.provider ? this.provider.flyTo(c, zoom, this.columns() ? pitch : 0) : Promise.resolve();
  }

  /** Plays the review-drop animation over a place's column. */
  drop(placeId: number, stars: number | null, caption: string): void {
    const p = this.places().find((x) => x.id === placeId);
    if (!p || !this.provider) return;
    const d = this.drawn(p);
    dropEmoji(this.provider, this.overlayEl().nativeElement, { lat: d.lat, lng: d.lng, heightPx: this.provider.columnHeightPx(d) }, stars, caption);
  }

  project(c: LngLat): { x: number; y: number } | null {
    return this.provider?.project(c) ?? null;
  }

  columnTopPx(p: PlaceSummary): number {
    return this.provider?.columnHeightPx(this.drawn(p)) ?? 0;
  }

  private scheduleLabels(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      this.refreshLabels();
      const open = this.picker();
      if (open && this.provider) this.picker.set({ ...open, ...this.pickerAnchor(open.group) });
      this.moved.emit();
    });
  }

  /** Pills over the top three spots of the city ranking (same order as the top list) and over dead spots that moved. */
  refreshLabels(): void {
    const p = this.provider;
    if (!p) return;
    const all = this.places();
    if (!this.columns()) {
      this.labels.set([]);
      const el = this.mapEl().nativeElement;
      this.markers.set(layoutMarkers(all, spot => p.project(spot), el.clientWidth, el.clientHeight,
        this.mapZoom() >= 15, this.selected(), this.dimmed()));
      return;
    }
    this.markers.set([]);
    const top = all
      .filter((x) => x.status !== 'dead' && x.score != null)
      .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || b.score! - a.score!)
      .slice(0, 3);
    const moved = all.filter((x) => x.status === 'dead' && x.movedToPlaceId != null);
    const label = (x: PlaceSummary, dead: boolean): Label => {
      const d = this.drawn(x);
      const { x: px, y } = p.project(d);
      const target = dead ? all.find((t) => t.id === x.movedToPlaceId)?.name ?? '' : '';
      return {
        id: x.id,
        text: dead ? this.movedLabel()(target) : x.name,
        score: dead ? null : x.score!.toFixed(1),
        x: px,
        y: y - p.columnHeightPx(d),
        dead,
      };
    };
    this.labels.set([...top.map((x) => label(x, false)), ...moved.map((x) => label(x, true))]);
  }
}
