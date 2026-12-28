import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, Injector, input, linkedSignal, signal, untracked, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { placeHeading, placeTown, type CityStats, type LeaderboardRow, type PlaceDetail, type PlaceSummary, type ReviewResult } from '@kebabarium/shared';
import { AuthStore } from '../auth/auth.store';
import { BootScreenComponent } from '../boot/boot-screen.component';
import { BootState } from '../boot/boot.state';
import { ApiService } from '../core/api.service';
import { cityTitle, ConfigStore, localizedCity } from '../core/config.store';
import { launch } from '../core/launch';
import { DashboardView } from '../dashboard/dashboard.view';
import { CutPage } from '../groups/cut.page';
import { GroupsPage } from '../groups/groups.page';
import { ListPanel } from '../list/list.panel';
import { PlaceRow } from '../list/place-row.component';
import { PlacesFilter } from '../list/places.filter';
import type { Insets } from '../map/camera';
import { MapControls } from '../map/map-controls.component';
import type { LngLat } from '../map/map-provider';
import { MapComponent } from '../map/map.component';
import { webglAvailable } from '../map/webgl';
import { DockComponent, type Section } from '../nav/dock.component';
import { LauncherActivity } from '../nav/launcher-activity';
import { NavbarComponent } from '../nav/navbar.component';
import { SearchBox } from '../nav/search.component';
import { NearbyPanel } from '../nearby/nearby.panel';
import { NearbyService } from '../nearby/nearby.service';
import { Graphics } from '../ninja/graphics';
import { ChatPanel } from '../panels/chat.panel';
import { FeedPanel, type DropEvent } from '../panels/feed.panel';
import { LeaderboardPanel, topPlaces } from '../panels/leaderboard.panel';
import { TalkTabs } from '../panels/talk-tabs.component';
import { PlaceCardComponent } from '../place/place-card.component';
import { VisitAsk } from '../place/visit-ask.component';
import type { Trip } from '../place/visit.store';
import { LayoutStore, type PanelId } from '../state/layout.store';
import { ViewStore } from '../state/view.store';
import { GlassPanelComponent } from '../ui/glass-panel.component';
import { IconComponent } from '../ui/icon.component';
import { SlotsComponent } from './slots.component';

const PLACES_REFRESH_MS = 120_000;
/** Wait for a pause in typing before the camera moves. */
const FIT_MS = 450;

/** The city map. `/lviv` shows the city and `/lviv/place/7` the same screen with a place open. */
@Component({
  selector: 'kb-home',
  imports: [BootScreenComponent, ChatPanel, CutPage, DashboardView, DockComponent, FeedPanel, GlassPanelComponent, GroupsPage, IconComponent, LeaderboardPanel, ListPanel, MapComponent, MapControls, NavbarComponent, NearbyPanel, PlaceCardComponent, PlaceRow, RouterLink, SearchBox, SlotsComponent, TalkTabs, TranslocoDirective, VisitAsk],
  providers: [NearbyService, PlacesFilter],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'escape()' },
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss',
})
export class HomePage {
  /** Route params (component input binding). */
  readonly city = input.required<string>();
  readonly id = input<string>();
  /** `?review=1` opens the rating form of the place. */
  readonly review = input<string>();

  protected readonly cfg = inject(ConfigStore);
  readonly layout = inject(LayoutStore);
  protected readonly auth = inject(AuthStore);
  protected readonly nearby = inject(NearbyService);
  readonly boot = inject(BootState);
  protected readonly view = inject(ViewStore);
  protected readonly filter = inject(PlacesFilter);
  private readonly graphics = inject(Graphics);
  private readonly activity = inject(LauncherActivity);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly transloco = inject(TranslocoService);
  protected readonly lang = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });
  private readonly text = (key: string, params: (v: never) => object) => computed(() => {
    this.lang();
    return (v: string | number) => this.transloco.translate(key, params(v as never));
  });
  readonly movedLabel = this.text('map.moved', (name: string) => ({ name }));
  readonly clusterLabel = this.text('map.cluster', (n: number) => ({ n }));
  readonly groupLabel = this.text('map.group', (n: number) => ({ n }));

  readonly map = viewChild(MapComponent);
  readonly places = signal<PlaceSummary[]>([]);
  readonly placesFailed = signal(false);
  readonly stats = signal<CityStats | null>(null);
  readonly dimmed = signal<Set<number>>(new Set());
  readonly dash = computed(() => this.view.view() === 'dash');

  // ---------- the open place ----------
  readonly selectedId = linkedSignal<number | null>(() => {
    const id = this.id();
    return id === undefined ? null : /^\d+$/.test(id) ? Number(id) : 0;
  });
  /** Came straight to a place, usually from a search engine: the card leads back to the city. */
  readonly entry = signal(false);
  readonly detail = signal<PlaceDetail | null>(null);
  readonly selected = computed<PlaceSummary | undefined>(() => {
    const id = this.selectedId();
    if (id === null) return undefined;
    const detail = this.detail();
    return this.places().find(p => p.id === id) ?? (detail?.id === id ? detail : undefined);
  });
  /** Stars chosen in the open card; null: no rating form. */
  readonly rating = linkedSignal<number | null>(() => { this.selectedId(); return null; });
  private opener: HTMLElement | null = null;

  // ---------- sections ----------
  /** The list is open to choose what to rate. */
  readonly choosing = linkedSignal(() => { this.layout.section(); return false; });
  readonly slotsOpen = linkedSignal(() => { this.city(); this.view.view(); return false; });
  readonly results = computed(() => this.filter.apply(this.places()));
  readonly alive = computed(() => this.results().filter(p => p.status !== 'dead'));
  readonly topOpen = computed(() => this.layout.isOpen('lb'));
  readonly mapPlaces = computed(() => {
    const shown = this.topOpen() ? topPlaces(this.places()) : this.filter.active() ? this.results() : this.places();
    const selected = this.selected();
    return selected && !shown.some(p => p.id === selected.id) ? [...shown, selected] : shown;
  });
  readonly nearOpen = computed(() => !!this.nearby.result() && this.layout.isOpen('near') && !(this.layout.mobile() && this.nearby.phase() === 'scanning'));
  readonly quiet = computed(() => !this.dash() && this.selectedId() === null && !this.layout.section() && !this.slotsOpen() && this.nearby.phase() === 'idle');
  readonly quip = computed(() => {
    this.lang();
    return this.quiet() && !this.filter.active() ? this.transloco.translate('npc.champion') : '';
  });

  // ---------- map ----------
  readonly mapFailed = signal(false);
  readonly canShowMap = computed(() => !this.mapFailed() && (this.cfg.config()?.mapProvider === 'google' || webglAvailable()));
  readonly mapReady = signal(false);
  readonly currentCity = computed(() => this.cfg.cities().find(c => c.slug === this.city()) ?? null);
  readonly displayCity = computed(() => { const c = this.currentCity(); return c ? localizedCity(c, this.lang()) : this.city(); });
  readonly bootStats = computed(() => { const stats = this.stats(); return stats ? { ...stats, city: this.displayCity() } : null; });
  readonly title = computed(() => { const c = this.currentCity(); return c ? cityTitle(c, this.lang()) : ''; });
  readonly ranked = computed(() => this.alive().sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity)));

  private readonly start = document.getElementById('city-start');

  constructor() {
    this.cityStart();
    void this.cfg.load().then(() => {
      if (!this.currentCity() && this.cfg.cities().length) void this.router.navigate(['/not-found'], { skipLocationChange: true });
    });
    let first = true;
    effect(() => {
      const id = this.selectedId();
      if (first && id !== null) {
        this.entry.set(true);
        this.boot.shown.set(true);
        if (untracked(this.dash)) this.view.set('3d');
        if (untracked(this.review) === '1') this.rating.set(0);
      }
      first = false;
      if (id === null) this.entry.set(false);
    });

    const title = inject(Title);
    // The same titles the server sends, so they survive the page starting up.
    effect(() => {
      const city = this.currentCity();
      if (!city) return;
      const lang = this.lang(), name = localizedCity(city, lang), place = this.selected();
      title.setTitle(place
        ? [placeHeading(place), placeTown(place.address, city, name)].filter(Boolean).join(' · ') + (lang === 'uk' ? ' | Кебабаріум' : ' | Kebabarium')
        : lang === 'pl' ? `Kebab i shawarma · ${name} | Kebabarium`
        : lang === 'en' ? `Shawarma and kebab · ${name} | Kebabarium`
        : `Шаурма та кебаб · ${city.name} | Кебабаріум`);
    });

    effect((onCleanup) => {
      const slug = this.city();
      untracked(() => {
        if (this.nearby.phase() !== 'idle' && this.nearby.switchingTo !== slug && this.nearby.phase() !== 'pick') this.closeNearby();
        this.filter.reset();
      });
      this.places.set([]);
      this.placesFailed.set(false);
      this.statsLoaded = false;
      this.stats.set(null);
      untracked(() => this.loadPlaces(slug));
      const t = setInterval(() => { if (!document.hidden) this.loadPlaces(slug); }, PLACES_REFRESH_MS);
      onCleanup(() => clearInterval(t));
    });

    // The camera follows the open place…
    let focused: number | null = null;
    effect(() => {
      const place = this.selected();
      if (this.selectedId() === null) focused = null;
      if (!place || !this.mapReady() || focused === place.id) return;
      const instant = focused === null && untracked(this.entry);
      focused = place.id;
      untracked(() => this.focus(place, instant ? 0 : undefined));
    });
    // …and what the list or the top is showing.
    const shown = computed(() => this.topOpen() ? 'top' : this.filter.active()
      ? [this.filter.query().trim(), this.filter.good(), this.filter.district(), this.filter.chain()].join('\n') : '');
    effect((onCleanup) => {
      if (!shown() || !this.mapReady() || !this.places().length) return;
      const t = setTimeout(() => {
        if (this.selectedId() === null && !this.dash()) this.map()?.fit(this.mapPlaces(), this.insets());
      }, FIT_MS);
      onCleanup(() => clearTimeout(t));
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
    inject(DestroyRef).onDestroy(() => {
      this.nearby.close();
      this.layout.close();
    });
  }

  /** Phones get a searchable list from the server first; it steps aside when the map is ready. */
  private cityStart(): void {
    const panel = this.start;
    if (!panel) return;
    if (!matchMedia('(max-width:800px)').matches) return panel.remove();
    this.boot.shown.set(true);
    // Never block navigation if the provider is slow or fails.
    const timer = setTimeout(() => panel.classList.add('ready'), 5000);
    inject(DestroyRef).onDestroy(() => { clearTimeout(timer); panel.remove(); });
    effect(() => {
      if (this.mapFailed() || !this.canShowMap()) panel.classList.add('ready');
      if (!this.mapReady()) return;
      clearTimeout(timer);
      if (panel.dataset['hold'] || panel.scrollTop || panel.contains(document.activeElement) || panel.querySelector('input')?.value) panel.classList.add('ready');
      else panel.remove();
    });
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

  // ---------- opening and closing ----------
  /** Opens a place's card, with a rating already chosen when `stars` is given. */
  select(id: number, stars: number | null = null, city = this.city()): void {
    if (this.dash()) this.view.set('3d');
    this.graphics.panelOpen.set(false);
    this.slotsOpen.set(false);
    const from = this.selectedId();
    if (from === null) this.opener = document.activeElement as HTMLElement | null;
    this.selectedId.set(id);
    this.rating.set(stars);
    // One step back returns to the city however many places were opened from each other.
    void this.router.navigate(['/', city, 'place', id], { replaceUrl: from !== null });
    afterNextRender(() => document.querySelector<HTMLElement>('kb-place-card .card')?.focus({ preventScroll: true }), { injector: this.injector });
  }

  closePlace(): void {
    if (this.selectedId() === null) return;
    // "← Lviv" after a search engine: show the whole city, not one street.
    if (this.entry()) this.overview();
    this.selectedId.set(null);
    void this.router.navigate(['/', this.city()], { replaceUrl: true });
    const opener = this.opener;
    this.opener = null;
    afterNextRender(() => { if (opener?.isConnected) opener.focus({ preventScroll: true }); }, { injector: this.injector });
  }

  escape(): void {
    if (!document.querySelector('dialog[open], .kb-pick')) this.closePlace();
  }

  onPlaceClick(id: number): void {
    const place = this.places().find(p => p.id === id);
    if (place && this.nearby.mapClicked(place)) return;
    this.select(id);
  }

  onMapClick(c: LngLat): void {
    if (this.nearby.mapClicked(c)) return;
    if (this.selectedId() !== null) this.closePlace();
    else if (this.layout.mobile() && !this.layout.isOpen('near')) this.layout.close();
  }

  go(section: Section): void {
    if (section === 'rate' && this.selectedId() !== null && this.selected()?.status !== 'dead') {
      this.rating.update(stars => stars ?? 0);
      return;
    }
    switch (section) {
      case 'map':
        if (this.quiet()) this.overview();
        this.show(null);
        break;
      case 'top': this.show('lb'); break;
      case 'rate':
        this.filter.reset();
        this.show('list');
        this.choosing.set(true);
        break;
      case 'friends': this.show('groups'); break;
      case 'game':
        this.activity.acknowledge();
        this.show('cut');
        break;
    }
  }

  show(panel: PanelId | null): void {
    if (this.dash()) this.view.set('3d');
    this.closePlace();
    this.slotsOpen.set(false);
    this.graphics.panelOpen.set(false);
    if (this.nearby.phase() !== 'idle') this.closeNearby();
    if (panel) this.layout.open(panel);
    else this.layout.close();
  }

  openList(): void {
    if (!this.layout.isOpen('list')) this.show('list');
  }

  openFirst(): void {
    const best = this.filter.query().trim() ? this.alive().sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity))[0] : undefined;
    if (best) this.pick(best.id);
  }

  /** A place chosen in a list: opens it, or its rating form when choosing what to rate. */
  pick(id: number): void {
    this.select(id, this.choosing() ? 0 : null);
  }

  /** A chain or a district of the top becomes a filter. */
  openGroup(row: LeaderboardRow): void {
    this.filter.reset();
    if (row.kind === 'chains') this.filter.chain.set(Number(row.id));
    else this.filter.district.set(row.name);
    this.show('list');
  }

  answerVisit({ trip, stars }: { trip: Trip; stars: number }): void {
    this.select(trip.id, stars, trip.city);
  }

  startNearby(manual = false): void {
    this.show(null);
    this.filter.reset();
    launch.record('near');
    void this.nearby.start(manual);
  }

  closeNearby(): void {
    this.nearby.close();
    this.layout.collapse('near');
  }

  // ---------- reviews ----------
  onRated(r: ReviewResult & { placeId: number }): void {
    // A moderated edit can remove a previously published score.
    this.loadPlaces(this.city(), true);
    if (r.status === 'published') this.map()?.drop(r.placeId, null, this.auth.me()?.displayName ?? '✨');
  }

  onDrop(d: DropEvent): void {
    this.map()?.drop(d.placeId, d.stars, d.caption);
  }

  // ---------- camera ----------
  private overview(): void {
    const city = this.currentCity();
    if (city) void this.map()?.flyTo(city.center, city.zoom, 58);
  }

  private insets(): Insets {
    if (!this.layout.mobile()) return { left: 500, right: 110, top: 170, bottom: 130 };
    // A phone's list covers most of the map: aim at what is seen once it is closed.
    return { left: 40, right: 50, top: 190, bottom: 190 };
  }

  private focus(place: LngLat, ms?: number): void {
    if (this.layout.mobile()) void this.map()?.focus(place, -innerWidth * .2, Math.max(136, innerHeight * .165) - innerHeight / 2, ms);
    else void this.map()?.focus(place, 200, 0, ms);
  }
}
