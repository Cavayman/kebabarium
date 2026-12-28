import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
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
import { shortAddress } from '@kebabarium/shared';
import { dropEmoji } from './emoji-drop';
import { MAP_PROVIDER_FACTORY, type LngLat, type MapProvider } from './map-provider';
import { ClusterMotion } from './cluster-motion';
import { Radar } from './radar';
import { Ninja } from '../ninja/ninja';
import { StageComponent, type Actor } from '../ninja/stage.component';
import { zoomMagic } from '../ninja/graphics';
import { GraphicsPanel } from '../ninja/graphics-panel';
import { layoutMarkers, markerOrder, type Marker } from './markers';
import { SPACING_M, spreadPlaces, type PlaceGroup, type Spread } from './spread';

/** Below this on-screen gap between neighbouring columns of a group, a click asks which place was meant. */
const PICK_BELOW_PX = 34;

interface Picker {
  group: PlaceGroup;
  items: PlaceSummary[];
  x: number;
  y: number;
}

interface NinjaMarker extends Actor {
  preview: Actor[];
  countOnly: boolean;
  ids: number[];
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
  imports: [Ninja,StageComponent,GraphicsPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: './map.component.html',
  styleUrl: './map.component.scss',
})
export class MapComponent {
  readonly city = input.required<City>();
  readonly columns = input(false);
  readonly pinsOnly = signal(false);
  readonly useColumns = computed(() => this.columns() && !this.pinsOnly());
  private readonly stage = viewChild(StageComponent);
  readonly proximity = signal(0);
  readonly selected = input<number | null>(null);
  readonly markers = signal<Marker[]>([]);
  private readonly ordered = computed(() => markerOrder(this.places(),this.selected(),this.dimmed()));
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
  readonly ninjas = signal<NinjaMarker[]>([]);
  // Preserve one hit target per cluster but render the actual branches together.
  readonly figures = computed(() => {
    const figures: Actor[] = [];
    for (const marker of this.ninjas()) {
      if (marker.preview.length) figures.push(...marker.preview);
      else figures.push(marker);
    }
    return figures;
  });
  private motion = new ClusterMotion();
  private settle = 0;
  private readonly animated = signal<Actor[] | null>(null);
  readonly rendered = computed(() => this.animated() ?? this.figures());
  readonly lightweight = computed(() => this.stage()?.lightweight() ?? false);
  readonly hasNinjas = computed(()=>this.useColumns() && this.places().length>0);
  private mapDestroyed=false;
  private groupLeads = new Map<number,number>();
  private orderedNinjas: PlaceSummary[] = [];
  readonly crown = signal<{ id: number; name: string; x: number; y: number } | null>(null);
  readonly championTitle = input('№1');
  readonly unavailable = output<void>();
  readonly picker = signal<Picker | null>(null);
  /** Places with grouped ones moved apart; recomputed when the places change. */
  private spread: Spread = { shown: [], groups: [], groupOf: new Map() };
  private shownById = new Map<number, PlaceSummary>();

  private readonly mapEl = viewChild.required<ElementRef<HTMLElement>>('mapEl');
  private readonly top = computed(() => this.places()
    .filter(x => x.status !== 'dead' && x.score != null)
    .sort((a,b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || b.score! - a.score!)
    .slice(0,3));
  private readonly movedPlaces = computed(() => this.places().filter(x => x.status === 'dead' && x.movedToPlaceId != null));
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
      this.useColumns();
      if (!this.providerReady()) return;
      untracked(() => {
        this.applyPlaces(places, dimmedIds);
        this.refreshLabels();
      });
    });
    effect(() => {
      const columns = this.useColumns();
      if (!this.providerReady()) return;
      // MapLibre emits move synchronously from jumpTo. Camera projection reads
      // marker signals, which must never restart this effect during a flight.
      untracked(()=>{
        this.picker.set(null);
        this.provider!.setPerspective(columns);
        if (columns && this.bootDone) this.grow();
        this.scheduleLabels();
      });
    });
    effect(() => {
      const id = this.selected();
      if (this.providerReady()) untracked(() => {
        this.refreshLabels();
        if (id != null && this.useColumns()) this.stage()?.react(id);
      });
    });
    effect(() => {
      const c = this.city();
      if (!this.providerReady() || c.id === this.cityId) return;
      this.cityId = c.id;
      void untracked(() => this.flyTo(c.center, c.zoom, 58));
    });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && this.picker.set(null);
    const resume = () => { if (!document.hidden) this.scheduleLabels(); };
    document.addEventListener('visibilitychange', resume);
    document.addEventListener('keydown', onKey);
    inject(DestroyRef).onDestroy(() => {
      this.mapDestroyed=true;
      document.removeEventListener('visibilitychange', resume);
      document.removeEventListener('keydown', onKey);
      cancelAnimationFrame(this.frame);
      cancelAnimationFrame(this.settle);
      this.offMove?.();
      this.radar?.hide();
      this.provider?.destroy();
    });
  }

  private async init(): Promise<void> {
    try {
      const p = await this.factory(this.providerKind(), this.config());
      await p.init(this.mapEl().nativeElement, this.city(), this.useColumns());
      this.provider = p;

      this.cityId = this.city().id;
      p.onPlaceClick((id) => this.columnClicked(id));
      p.onMapClick((c) => {
        if (this.useColumns()) {
          const {x,y}=p.project(c);
          let actor: NinjaMarker | undefined;
          let nearest=Infinity;
          for(const n of this.ninjas()){
            const dx=Math.abs(x-n.x), dy=n.y-y;
            if(dx>n.size/2 || dy>1.175*n.size || dy< -n.size*.075) continue;
            const distance=dx**2+(dy-n.size*.44)**2;
            if(distance<nearest) { actor=n; nearest=distance; }
          }
          if(actor) return this.activateNinja(actor);
          for (const group of this.spread.groups) {
            const center = p.project(group.center);
            const radius = p.metersToPixels(group.plateM,group.center);
            if (Math.hypot(x-center.x,(y-center.y)/Math.max(.3,Math.cos(p.pitch()*Math.PI/180))) <= radius)
              return this.openPicker(group);
          }
        }
        this.picker.set(null);
        this.mapClick.emit(c);
      });
      this.offMove = p.onMove(() => {
        if (!this.useColumns()) return this.scheduleLabels();
        this.refreshLabels();
        this.stage()?.syncCamera(this.rendered(),this.proximity(),this.dimmed());
        this.scheduleLabels(true);
      });
      this.radar = new Radar(p, this.overlayEl().nativeElement, item => {
        const spot = this.shownById.get(item.id);
        const {x,y} = p.project(spot ?? item);
        return { x, y: y - (spot ? this.columnTopPx(spot) : 32) };
      });
      this.providerReady.set(true);
      if (p.firstTiles && document.getElementById('city-start')) {
        void p.firstTiles.then(()=>{if(this.provider===p && !this.mapDestroyed) this.ready.emit();});
      } else this.ready.emit();
    } catch (e) {
      console.error('map init failed', e);
      this.unavailable.emit();
    }
  }

  private applyPlaces(places: PlaceSummary[], dimmedIds: Set<number>): void {
    if (!this.useColumns()) {
      this.shownById.clear();
      this.ninjas.set([]);
      this.resetMotion();
      this.provider!.setPlaces([]);
      this.picker.set(null);
      return;
    }
    // Drop stale memberships if IDs are reused with different coordinates.
    if (places.some(place=>{
      const prev=this.shownById.get(place.id);
      return prev && !this.spread.groupOf.has(place.id) && (place.lat!==prev.lat || place.lng!==prev.lng);
    })) this.groupLeads.clear();
    this.spread = spreadPlaces([...places].sort((a,b)=>a.id-b.id));
    this.orderedNinjas = [...this.spread.shown].sort((a,b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.id-b.id);
    this.shownById = new Map(this.spread.shown.map((p) => [p.id, p]));
    this.provider!.setPlaces([], { dimmedIds, plates: this.spread.groups.map((g) => ({ center: g.center, radiusM: g.plateM })) });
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

  activateNinja(n: NinjaMarker): void {
    if (n.ids.length === 1) return this.columnClicked(n.place.id);
    const ids = new Set<number>();
    for (const id of n.ids) {
      const group = this.spread.groupOf.get(id);
      if (group && this.provider!.metersToPixels(SPACING_M, group.center) < PICK_BELOW_PX) {
        group.ids.forEach(member => ids.add(member));
      } else ids.add(id);
    }
    this.openPicker({ ids: [...ids], center: n.place, ringM: 0, plateM: 0 });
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
      if (d) y = Math.min(y, p.project(d).y - this.columnTopPx(d));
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

  readonly street = shortAddress;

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
    if (this.useColumns()) this.provider?.growColumns();
    else this.scheduleLabels();
  }

  flyTo(c: LngLat, zoom: number, pitch?: number): Promise<void> {
    return this.provider ? this.provider.flyTo(c, zoom, this.useColumns() ? pitch : 0) : Promise.resolve();
  }
  async skyline(p:PlaceSummary){
    await this.flyTo(this.drawn(p),17.25,65);
    this.stage()?.react(p.id);
  }

  celebrateNearby(id: number): void {
    if (this.useColumns()) this.stage()?.react(id);
  }

  /** Plays the review-drop animation over a place's column. */
  drop(placeId: number, stars: number | null, caption: string): void {
    if (document.hidden || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const p = this.places().find((x) => x.id === placeId);
    if (!p || !this.provider) return;
    const d = this.drawn(p);
    if (this.useColumns()) this.stage()?.react(placeId);
    dropEmoji(this.provider, this.overlayEl().nativeElement, { lat: d.lat, lng: d.lng, heightPx: () => this.columnTopPx(d) }, stars, caption);
  }

  project(c: LngLat): { x: number; y: number } | null {
    return this.provider?.project(c) ?? null;
  }

  columnTopPx(p: PlaceSummary): number {
    if (!this.useColumns()) return 32;
    return this.ninjaSize() * 1.2;
  }

  private ninjaSize(): number {
    // Screen pixels, with a gentle slope through city and street zooms.
    const z=this.mapZoom();
    return Math.min(158,Math.max(42,46+(z-12)*9)+Math.max(0,z-15.5)*32);
  }

  private resetMotion() {
    cancelAnimationFrame(this.settle);
    this.animated.set(null);
    this.motion = new ClusterMotion();
  }

  private animateGroups(groups:NinjaMarker[], provider:MapProvider) {
    cancelAnimationFrame(this.settle);
    if (!groups.length || this.lightweight() || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this.resetMotion();
      return;
    }
    const projected = new Map<number,{x:number;y:number}>();
    for (const g of groups) projected.set(g.place.id,g);
    const actors=this.motion.layout(groups, id=>{
      const place=this.shownById.get(id);
      return projected.get(id) ?? (place ? provider.project(place) : undefined);
    }, performance.now());
    this.animated.set(actors);
    // Camera callbacks drive the transition while moving. Finish the last
    // split without recalculating geometry or asking the provider to repaint.
    const finish=()=>{
      this.animated.set(this.motion.sample(performance.now()));
      if (this.motion.active) this.settle=requestAnimationFrame(finish);
    };
    if (this.motion.active) this.settle=requestAnimationFrame(finish);
  }

  private scheduleLabels(projected=false): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (!projected || !this.useColumns()) this.refreshLabels();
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
    if (!this.useColumns()) {
      if (this.labels().length) this.labels.set([]);
      this.crown.set(null);
      const el = this.mapEl().nativeElement;
      this.markers.set(layoutMarkers(this.ordered(), spot => p.project(spot), el.clientWidth, el.clientHeight,
        this.mapZoom() >= 15));
      return;
    }
    if (this.markers().length) this.markers.set([]);
    this.proximity.set(zoomMagic(this.mapZoom()));
    const size = this.ninjaSize();
    const el = this.mapEl().nativeElement;
    const width=el.clientWidth, height=el.clientHeight;
    // Group before viewport clipping. A lead crossing the edge must not release
    // its neighbours. A small dead band absorbs projection rounding during zoom.
    const groups: NinjaMarker[] = [];
    const leads = new Map<number,number>();
    const plane=p.groupingPlane?.();
    const buckets=new Map<number,{anchor:{x:number;y:number};marker:NinjaMarker}[]>();
    const band=size*1.3;
    const dimmed=this.dimmed();
    for (const place of this.orderedNinjas) {
      const {x,y} = plane ? plane(place) : p.project(place);
      if (!Number.isFinite(x+y) || (x===-9999 && y===-9999)) continue;
      const previous=this.groupLeads.get(place.id);
      const row=Math.floor(y/band);
      const clash = buckets.get(row)?.find(({marker:n,anchor}) => {
        const slack = previous===n.place.id ? 1.11 : previous!=null ? .95 : 1;
        return Math.abs(anchor.x-x)<size*.72*slack && Math.abs(anchor.y-y)<size*1.15*slack;
      })?.marker;
      if (clash) {
        clash.ids.push(place.id);
        if(dimmed.has(clash.place.id) && !dimmed.has(place.id)) {
          clash.place=place;
          clash.x=x;
          clash.y=y;
        }
      }
      else {
        const marker:NinjaMarker={place,x,y,size,ids:[place.id],preview:[],countOnly:false};
        groups.push(marker);
        const entry={anchor:{x,y},marker};
        // The grouping anchor stays fixed even if a search promotes another member.
        const radius=1;
        for(let r=row-radius;r<=row+radius;r++){
          const bucket=buckets.get(r);
          if(bucket) bucket.push(entry);
          else buckets.set(r,[entry]);
        }
      }
    }
    for(const group of groups) for(const id of group.ids) leads.set(id,group.place.id);
    this.groupLeads=leads;
    if(plane) for(const group of groups) {
      const point=p.project(group.place);
      group.x=point.x;
      group.y=point.y;
    }
    const actors=groups.filter(({x,y})=>x >= -size && x <= width+size && y >= -size*.4 && y <= height+size*1.65);
    for(const marker of actors){
      if(marker.ids.length===1) continue;
      const {x,y,ids,preview}=marker;
      const trio=ids.length>=3;
      // At street scale there is room for two rows, even at a shared address.
      if(ids.length>3 && size>=70){
        marker.countOnly=true;
        const members=ids.slice().sort((a,b)=>Number(dimmed.has(a))-Number(dimmed.has(b))).slice(0,6);
        const cols=Math.ceil(members.length/2);
        members.forEach((id,i)=>{
          const row=i<cols?0:1, count=row?members.length-cols:cols;
          const dx=(i%cols-(count-1)/2)*.29;
          preview.push({place:this.shownById.get(id)!,x:x+dx*size,y:y-12-(1-row)*size*.4,size:size*.47});
        });
        continue;
      }
      marker.countOnly=ids.length>3 || (trio && size<70);
      const foot=Math.max(.075, 10/size);
      // Keep the lead branch centred in the back row of a trio.
      const add=(place:PlaceSummary,dx:number,dy:number,scale:number)=>{
        preview.push({place,x:x+dx*size,y:y-dy*size,size:size*scale});
      };
      add(marker.place,trio?0:-.205,trio?foot+.32:foot,trio?.59:.73);
      for(const muted of [false,true]){
        for(const id of ids){
          if(preview.length===3) break;
          if(id===marker.place.id || dimmed.has(id)!==muted) continue;
          const place=this.shownById.get(id);
          if(place) add(place,trio && preview.length===1?-.208:.208,foot,trio?.59:.71);
        }
      }
      // Match the order of the scores under the figures, from left to right.
      if(trio) [preview[0],preview[1]]=[preview[1]!,preview[0]!];
    }
    this.ninjas.set(actors);
    this.animateGroups(actors,p);
    const top = this.top();
    const moved = this.movedPlaces();
    const label = (x: PlaceSummary, dead: boolean): Label => {
      const d = this.drawn(x);
      const { x: px, y } = p.project(d);
      const target = dead ? all.find((t) => t.id === x.movedToPlaceId)?.name ?? '' : '';
      return {
        id: x.id,
        text: dead ? this.movedLabel()(target) : x.name,
        score: dead ? null : x.score!.toFixed(1),
        x: px,
        y: y - this.columnTopPx(d),
        dead,
      };
    };
    const visible: Label[] = [];
    const first = top[0];
    const leader = first?.rank === 1 && !this.dimmed().has(first.id) ? label(first, false) : null;
    const crown = leader ? { id: leader.id, name: leader.text, x: leader.x, y: leader.y } : null;
    const labelSpace=(id:number,x:number,y:number,width:number)=>
      x>=width/2 && x<=el.clientWidth-width/2 && y>=32 && y<el.clientHeight &&
      !actors.some(n=>n.place.id!==id && Math.abs(n.x-x)<(width+n.size*.84)/2 && n.y>y-30 && n.y-n.size*1.18<y-4);
    if (crown && el.clientWidth) {
      // A neighbour can sit just behind the champion. Lift the crown slightly
      // without losing its visual connection to the winning wrap.
      for (const lift of [0, 8, 16, 24]) {
        if (labelSpace(crown.id, crown.x, crown.y - lift, 32)) {
          crown.y -= lift;
          break;
        }
      }
    }
    this.crown.set(crown);
    for (const item of [...top.map(x => label(x,false)), ...moved.map(x => label(x,true))]) {
      if (actors.some(n => n.place.id !== item.id && n.ids.includes(item.id))) continue;
      if (crown && item.id === crown.id) item.y = crown.y - 30;
      if (el.clientWidth) {
        const fits = (width: number) => labelSpace(item.id,item.x,item.y,width) &&
          (!crown || crown.id === item.id || Math.abs(item.y-crown.y) >= 30 || Math.abs(item.x-crown.x) > width/2 + 18) &&
          !visible.some(other => Math.abs(item.y-other.y) < 27 && Math.abs(item.x-other.x) < width/2 + (other.text ? 110 : 23));
        if (!fits(Math.min(220,56 + item.text.length*7))) {
          if (!item.score || !fits(46)) continue;
          item.text = '';
        }
      }
      visible.push(item);
    }
    this.labels.set(visible);
  }
}
