import { Title } from '@angular/platform-browser';
import { FirstTip } from '../ui/first-tip';
import { launch } from '../core/launch';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, linkedSignal, signal, untracked, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { ratingColor, type PlaceSummary } from '@kebabarium/shared';
import { ApiService } from '../core/api.service';
import { localAddress, localizedCity, cityTitle, ConfigStore } from '../core/config.store';
import { MapComponent } from '../map/map.component';
import { Encounter } from '../ninja/encounter';
import type { LngLat } from '../map/map-provider';
import { webglAvailable } from '../map/webgl';
import { DockComponent } from '../nav/dock.component';
import { AuthUiStore } from '../auth/auth-ui.store';
import { Graphics } from '../ninja/graphics';
import { Launcher, type Destination } from '../nav/launcher';
import { NavbarComponent } from '../nav/navbar.component';
import { FeedPanel, type DropEvent } from '../panels/feed.panel';
import { LeaderboardPanel } from '../panels/leaderboard.panel';
import { LegendComponent } from '../panels/legend.component';
import { LayoutStore } from '../state/layout.store';
import { IconComponent } from '../ui/icon.component';
import { ToastService } from '../ui/toast';
import { AuthStore } from '../auth/auth.store';
import { PlaceCardComponent } from '../place/place-card.component';
import { ReviewModalComponent } from '../review/review-modal.component';
import { NearbyPanel } from '../nearby/nearby.panel';
import { AccountComponent } from '../auth/account.component';
import { BootScreenComponent } from '../boot/boot-screen.component';
import { BootState } from '../boot/boot.state';
import type { CityStats } from '@kebabarium/shared';
import { NearbyService } from '../nearby/nearby.service';
import { DashboardView } from '../dashboard/dashboard.view';
import { ChatPanel } from '../panels/chat.panel';
import { ViewStore } from '../state/view.store';
import { CutPage } from '../groups/cut.page';
import { GroupsPage } from '../groups/groups.page';
import { GlassPanelComponent } from '../ui/glass-panel.component';
import { SlotsComponent } from './slots.component';

const PLACES_REFRESH_MS = 120_000;

@Component({
  selector: 'kb-home',
  imports: [FirstTip, Launcher, RouterLink, GlassPanelComponent, GroupsPage, CutPage, Encounter, SlotsComponent, ChatPanel, DashboardView, MapComponent, NavbarComponent, LeaderboardPanel, FeedPanel, LegendComponent, DockComponent, IconComponent, PlaceCardComponent, ReviewModalComponent, NearbyPanel, AccountComponent, BootScreenComponent, TranslocoDirective],
  providers: [NearbyService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss',
})
export class HomePage {
  /** Route param `:city` (component input binding). */
  readonly city = input.required<string>();

  protected readonly cfg = inject(ConfigStore);
  protected readonly layout = inject(LayoutStore);
  protected readonly auth = inject(AuthStore);
  protected readonly nearby = inject(NearbyService);
  protected readonly boot = inject(BootState);
  protected readonly view = inject(ViewStore);
  readonly dash = computed(() => this.view.view() === 'dash');
  readonly stats = signal<CityStats | null>(null);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly transloco = inject(TranslocoService);
  private readonly lang = toSignal(this.transloco.langChanges$, { initialValue: 'uk' });
  readonly movedLabel = computed(() => {
    this.lang();
    return (name: string) => this.transloco.translate('map.moved', { name });
  });
  readonly clusterLabel = computed(() => {
    this.lang();
    return (n: number) => this.transloco.translate('map.cluster', { n });
  });
  readonly groupLabel = computed(() => {
    this.lang();
    return (n: number) => this.transloco.translate('map.group', { n });
  });

  readonly map = viewChild(MapComponent);
  private readonly card = viewChild(PlaceCardComponent);
  readonly places = signal<PlaceSummary[]>([]);
  readonly championId = computed(() => this.places().find(p => p.rank === 1)?.id);
  readonly dimmed = signal<Set<number>>(new Set());
  readonly selectedId = linkedSignal<number|null>(()=>{this.city();this.view.view();return null;});
  readonly meeting = signal(false);
  readonly origin = signal<{x:number; y:number; height:number} | null>(null);
  readonly guest = computed(() => this.meeting() ? this.places().find(p => p.id === this.selectedId()) : undefined);
  readonly slotsOpen = linkedSignal(()=>{this.city();this.view.view();return false;});
  private readonly authUi=inject(AuthUiStore);
  private readonly graphics=inject(Graphics);
  readonly gameTarget=signal<{id:'cook'|'hero'|'book'|'race'|'friends'}|null>(null);
  readonly roomTarget=signal<{id:'board'|'plans'|'debts'|'talk'}|null>(null);

  searchPick(id:number){
    if(this.dash()) this.view.set('3d');
    this.closeNearby();
    this.graphics.panelOpen.set(false);
    this.focusPlace(id);
  }

  launch(id:Destination){
    this.selectedId.set(null);
    this.graphics.panelOpen.set(false);
    switch(id){
      case 'city': this.authUi.cityOpen.set(true); return;
      case 'profile':
        if(this.auth.me()) void this.router.navigate(['/me'],{queryParams:{city:this.city()}});
        else this.authUi.loginOpen.set(true);
        return;
      case 'privacy': void this.router.navigate(['/privacy'],{queryParams:{city:this.city()}}); return;
      case 'review': this.openReview(); return;
      case 'near': this.startNearby(); return;
      case 'cook': case 'book': case 'hero': case 'race': case 'friends':
        this.gameTarget.set({id});
        this.showPanel('cut');
        return;
      case 'plans': case 'board': case 'debts': case 'groups':
        this.roomTarget.set({id:id==='groups'?'talk':id});
        this.showPanel('groups');
        return;
      case 'dash':
        this.layout.closeSheets();
        this.view.set('dash');
        return;
      case 'graphics':
        this.layout.closeSheets();
        this.view.set('3d');
        this.graphics.panelOpen.set(true);
        return;
    }
    if(this.dash()) this.view.set('3d');
    switch(id){
      case 'slots': this.slotsOpen.set(true); break;
      case 'lb': this.layout.collapse('groups');this.layout.open('lb');break;
      case 'feed': this.layout.collapse('cut');this.closeNearby();this.layout.open('feed');break;
      case 'chat': this.layout.open('chat');break;
    }
  }

  showPanel(id:'groups'|'cut'){
    if(this.dash()) this.view.set('3d');
    this.selectedId.set(null);
    this.layout.open(id);
  }
  readonly placesFailed = signal(false);
  readonly mapFailed = signal(false);
  readonly canShowMap = computed(() => !this.mapFailed() &&
    (this.cfg.config()?.mapProvider === 'google' || webglAvailable()));
  readonly mapReady = signal(false);

  readonly currentCity = computed(() => this.cfg.cities().find((c) => c.slug === this.city()) ?? null);
  readonly displayCity=computed(()=>{const c=this.currentCity();return c?localizedCity(c,this.lang()):this.city()});
  readonly bootStats=computed(()=>{const stats=this.stats();return stats?{...stats,city:this.displayCity()}:null});
  address(s:string|null|undefined){return localAddress(s,this.lang())}
  readonly title = computed(() => {
    const c = this.currentCity();
    return c ? cityTitle(c, this.lang()) : '';
  });
  readonly ranked = computed(() =>
    [...this.places()].filter((p) => p.status !== 'dead').sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || (b.score ?? -1) - (a.score ?? -1)),
  );

  private readonly start = document.getElementById('city-start');
  constructor() {
    effect(()=>{
      if(!this.layout.isOpen('groups'))this.roomTarget.set(null);
      if(!this.layout.isOpen('cut'))this.gameTarget.set(null);
    });
    if(this.start){
      const panel=this.start;
      if(!matchMedia('(max-width:800px)').matches) panel.remove();
      else {
        this.boot.shown.set(true);
        // Never block navigation if the provider is slow or fails.
        const timer=setTimeout(()=>panel.classList.add('ready'),5000);
        inject(DestroyRef).onDestroy(()=>{clearTimeout(timer);panel.remove();});
        effect(()=>{
          if(this.mapFailed() || !this.canShowMap()) panel.classList.add('ready');
          if(!this.mapReady()) return;
          clearTimeout(timer);
          if(panel.dataset['hold'] || panel.scrollTop || panel.contains(document.activeElement) ||
              panel.querySelector('input')?.value) panel.classList.add('ready');
          else panel.remove();
        });
      }
    }

    const title=inject(Title);
    effect(()=>{
      const city=this.currentCity();
      if(city) title.setTitle(this.lang()==='pl'?'Kebab i shawarma · '+localizedCity(city,'pl')+' | Kebabarium':this.lang()==='en'
        ? 'Shawarma and kebab · '+(city.nameEn || city.name)+' | Kebabarium'
        : 'Шаурма та кебаб · '+city.name+' | Кебабаріум');
    });
    void this.cfg.load().then(() => {
      if (!this.currentCity() && this.cfg.cities().length) void this.router.navigate(['/not-found'], { skipLocationChange: true });
    });
    effect((onCleanup) => {
      const slug = this.city();
      untracked(() => {
        if (this.nearby.phase() !== 'idle' && this.nearby.switchingTo !== slug && this.nearby.phase() !== 'pick') this.closeNearby();
      });
      this.places.set([]);
      this.placesFailed.set(false);
      this.statsLoaded = false;
      this.stats.set(null);
      untracked(() => this.loadPlaces(slug));
      const t = setInterval(() => { if (!document.hidden) this.loadPlaces(slug); }, PLACES_REFRESH_MS);
      onCleanup(() => clearInterval(t));
    });
    this.nearby.attach({
      currentCity: () => this.city(),
      switchCity: async slug => {
        const ok = await this.router.navigate(['/', slug]);
        // Let the new map input and city-centre flight start before the GPS flight.
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        return ok;
      },
      flyTo: (c, zoom, pitch) => this.map()?.flyTo(c, zoom, pitch) ?? Promise.resolve(),
      radar: () => this.map()?.radar ?? null,
      celebrate: id => this.map()?.celebrateNearby(id),
      setLit: (ids) => {
        this.dimmed.set(ids ? new Set(this.places().filter((p) => !ids.has(p.id)).map((p) => p.id)) : new Set());
        if (ids) this.layout.open('near');
      },
    });
    inject(DestroyRef).onDestroy(() => this.nearby.close());
  }

  private statsLoaded = false;
  private request = 0;
  loadPlaces(slug: string, fresh = false): void {
    const request = ++this.request;
    if (!this.statsLoaded) {
      this.statsLoaded = true;
      this.api.stats(slug).subscribe({ next: (s) => { if (this.city() === slug) this.stats.set(s); }, error: () => undefined });
    }
    this.api.places(slug, fresh).subscribe({
      next: (places) => {
        if (request !== this.request || this.city() !== slug) return;
        this.places.set(places);
        this.placesFailed.set(false);
      },
      // Keep the current map during a temporary outage; an empty one needs an explanation.
      error: () => { if (request === this.request) this.placesFailed.set(!this.places().length); },
    });
  }

  onMapReady(): void {
    this.mapReady.set(true);
    if (this.boot.shown()) this.map()?.grow();
  }

  onBootDone(): void {
    this.boot.shown.set(true);
    if (this.mapReady()) this.map()?.grow();
  }

  onPlaceClick(id: number): void {
    const place = this.places().find(p => p.id === id);
    if (place && this.nearby.mapClicked(place)) return;
    this.layout.closeSheets();
    this.meeting.set(!!place);
    this.origin.set(null);
    this.selectedId.set(id);
    this.anchorCard();
  }

  onMapClick(c: LngLat): void {
    if (this.nearby.mapClicked(c)) return;
    this.selectedId.set(null);
    this.layout.closeSheets();
  }

  /** Desktop: the card floats next to its column top and follows the camera. */
  readonly cardPos = signal<{ x: number; y: number } | null>(null);
  anchorCard(): void {
    const id = this.selectedId();
    const p = id == null ? null : this.places().find((x) => x.id === id);
    const m = this.map();
    const xy = p && m ? m.projectPlace(p) : null;
    if (!p || !m || !xy) return this.cardPos.set(null);
    const top = xy.y - m.columnTopPx(p);
    if (this.meeting()) {
      const marker = m.figures().find(n => n.place.id === p.id) ?? m.ninjas().find(n => n.ids.includes(p.id));
      const height = marker ? marker.size * 1.2 : xy.y - top;
      this.origin.set({x:marker?.x ?? xy.x, y:(marker?.y ?? xy.y)-height/2, height});
    }
    const w = 344;
    const side = xy.x + 100 + w + 12 <= innerWidth ? xy.x + 100 : xy.x - w - 100;
    const x = Math.max(12, Math.min(side, innerWidth - w - 12));
    const y = Math.max(70, Math.min(top - 85, innerHeight - 476));
    this.cardPos.set({ x, y });
  }

  // ---------- reviews ----------
  readonly reviewFor = signal<number | null | undefined>(undefined); // undefined = closed, null = no preselection
  private readonly toast = inject(ToastService);

  onReviewed(r: { status: 'published' | 'pending'; placeId: number }): void {
    this.toast.show(
      this.transloco.translate('review.sent', {
        status: this.transloco.translate(r.status === 'published' ? 'review.statusPublished' : 'review.statusPending'),
      }),
    );
    // A moderated edit can remove a previously published score.
    this.loadPlaces(this.city(), true);
    if (this.selectedId() === r.placeId) this.card()?.refresh();
    if (r.status === 'published') {
      const me = this.auth.me();
      this.map()?.drop(r.placeId, null, me ? me.displayName : '✨');
    }
  }

  onDrop(d: DropEvent): void {
    this.map()?.drop(d.placeId, d.stars, d.caption);
  }

  focusPlace(id: number): void {
    const p = this.places().find((x) => x.id === id);
    if (!p) return;
    this.onPlaceClick(id);
    void this.map()?.flyTo(p, 15, 55).then(() => this.anchorCard());
  }

  openReview(placeId: number | null = null): void {
    this.reviewFor.set(placeId);
  }

  startNearby(manual = false): void {
    if (this.dash()) this.view.set('3d'); // the radar lives on the map
    this.selectedId.set(null);
    if (this.layout.mobile()) this.layout.closeSheets();
    launch.record('near');
    void this.nearby.start(manual);
  }

  closeNearby(): void {
    this.nearby.close();
    this.layout.collapse('near');
  }

  color(p: PlaceSummary): string {
    return ratingColor(p.score, p.status === 'dead');
  }
}
