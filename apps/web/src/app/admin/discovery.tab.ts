import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { map, Observable, Subscription, timeout } from 'rxjs';
import {
  catalogMatches,
  branchHints,
  branchTerms,
  validReviewLink,
  comparePoint,
  discoveryCities,
  suggestedBrands,
  type DiscoverySample,
  type DiscoveryStats,
  discoveryRows,
  insideCity,
  sourceKey,
  type CatalogEntry,
  type City,
  type DiscoveryHit,
  type DiscoverySource,
} from '@kebabarium/shared';
import { ConfigStore } from '../core/config.store';
import { fsqRelease } from './foursquare-index';
import { AggregatorCheck } from './aggregator-check';

const root = '/api/admin/discover';
const sources = ['osm', 'overture', 'wikidata', 'foursquare', 'alltheplaces'] as const;
type Result = 'fresh' | 'check' | 'known';
type FeedState = 'loading' | 'failed' | number;
function fetchArchive(source: 'overture' | 'foursquare', box: City['bbox'], brands?: string[]) {
  return new Observable<DiscoveryHit[]>((sub) => {
    const worker =
      source === 'overture'
        ? new Worker(new URL('./overture.worker', import.meta.url), { type: 'module' })
        : new Worker(new URL('./foursquare.worker', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (!Array.isArray(data)) return sub.error(new Error(source));
      sub.next(data);
      sub.complete();
    };
    worker.onerror = () => sub.error(new Error(source));
    worker.postMessage(brands ? { box, brands } : box);
    return () => worker.terminate();
  }).pipe(timeout(240000));
}

@Component({
  selector: 'kb-admin-discovery',
  imports: [FormsModule, TranslocoDirective, AggregatorCheck],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './discovery.tab.html',
  styleUrl: './discovery.tab.scss',
})
export class DiscoveryTab {
  readonly city = input.required<City>();
  private readonly http = inject(HttpClient);
  private readonly config = inject(ConfigStore);
  private requests = new Subscription();
  readonly sources = sources;
  readonly labels = {
    osm: 'OpenStreetMap',
    overture: 'Overture Places',
    wikidata: 'Wikidata',
    foursquare: 'Foursquare · ' + fsqRelease,
    alltheplaces: 'AllThePlaces',
  };
  readonly enabled = signal<Record<DiscoverySource, boolean>>({
    osm: true,
    overture: true,
    wikidata: false,
    foursquare: false,
    alltheplaces: false,
  });
  readonly states = signal<Partial<Record<DiscoverySource, FeedState>>>({});
  readonly busy = computed(
    () =>
      Object.values(this.states()).includes('loading') ||
      this.catalogBusy() ||
      this.comparing() ||
      this.reading(),
  );
  readonly expanded = signal(false);
  readonly brands = signal('');
  readonly words = computed(() => [
    ...new Set(
      this.brands()
        .split(',')
        .map((b) => b.trim())
        .filter(Boolean),
    ),
  ]);
  readonly badWords = computed(
    () =>
      this.expanded() &&
      (this.words().length > 10 || this.words().some((b) => b.length < 3 || b.length > 40)),
  );
  readonly pilot = computed(() => discoveryCities.some((p) => p.slug === this.city().slug));
  readonly google = signal<DiscoveryStats | null>(null);
  readonly comparing = signal(false);
  readonly reading = signal(false);
  readonly scanned = signal('');
  readonly leads = signal<NonNullable<DiscoverySample['leads']>>([]);
  readonly uniqueMatches = computed(
    () =>
      new Set(this.rows().flatMap((r) => r.matches.filter((m) => m.duplicate).map((m) => m.place.id))).size,
  );
  readonly activate = signal(false);
  private searchBrands?: string[];
  readonly catalogBusy = signal(false);
  readonly catalogError = signal(false);
  readonly catalog = signal<CatalogEntry[] | null>(null);
  readonly hits = signal<DiscoveryHit[]>([]);
  readonly branchNames = computed(() =>
    branchTerms(
      [...(this.expanded() ? this.words() : []), ...branchHints(this.city().slug)],
      [...this.hits(), ...this.leads(), ...(this.catalog() ?? []).filter((p) => p.status === 'open')],
      this.city(),
    ),
  );
  private readonly beforeBranches = signal<DiscoveryHit[] | null>(null);
  readonly branchResults = computed(() => {
    const prior = this.beforeBranches();
    if (!prior) return null;
    const keys = new Set(prior.map(sourceKey));
    const added = this.hits().filter((h) => !keys.has(sourceKey(h)));
    const baseline = [...prior, ...(this.catalog() ?? [])];
    const distant = added.filter(
      (h) => baseline.length && baseline.every((p) => comparePoint(h, p).distance > 125),
    );
    return {
      keys: new Set(added.map(sourceKey)),
      distant: distant.length,
      distantKeys: new Set(distant.map(sourceKey)),
      complete: !Object.values(this.states()).includes('failed'),
    };
  });
  readonly isolated = computed(() => {
    const entries = this.catalog();
    const feeds = this.states();
    if (
      !entries ||
      typeof feeds.foursquare !== 'number' ||
      Object.values(feeds).some((value) => typeof value !== 'number')
    )
      return null;
    const baseline = [...entries, ...this.hits().filter((h) => h.source !== 'foursquare')];
    if (!baseline.length) return null;
    return new Set(
      this.hits()
        .filter(
          (h) =>
            h.source === 'foursquare' &&
            !entries.some((p) => p.sourceKey === sourceKey(h)) &&
            baseline.every((p) => comparePoint(h, p).distance > 125),
        )
        .map(sourceKey),
    );
  });
  readonly osmStale = signal(false);
  readonly osmDate = computed(() =>
    this.hits()
      .find((h) => h.source === 'osm')
      ?.version?.slice(0, 10),
  );
  readonly filter = signal<Result | 'all' | 'branches' | 'distant'>('all');
  readonly query = signal('');
  readonly filters = ['all', 'fresh', 'check', 'known'] as const;
  readonly rows = computed(() => {
    const entries = this.catalog();
    return entries ? discoveryRows(this.hits(), entries) : [];
  });
  readonly visible = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.rows().filter(
      (r) =>
        (this.filter() === 'all' ||
          r.status === this.filter() ||
          (this.filter() === 'branches' && this.branchResults()?.keys.has(r.key)) ||
          (this.filter() === 'distant' && this.branchResults()?.distantKeys.has(r.key))) &&
        [r.hit.name, r.hit.address, r.hit.category, r.key, ...r.matches.map((m) => m.place.name)]
          .join(' ')
          .toLowerCase()
          .includes(q),
    );
  });
  readonly counts = computed(() => {
    const counts = { all: 0, fresh: 0, check: 0, known: 0 };
    for (const row of this.rows()) {
      counts.all++;
      counts[row.status]++;
    }
    return counts;
  });
  readonly draft = signal<DiscoveryHit | null>(null);
  readonly reviewed = signal(false);
  readonly evidence = signal('');
  readonly reviewUrl = signal('');
  readonly urlOK = computed(() => !this.reviewUrl().trim() || validReviewLink(this.reviewUrl().trim()));
  readonly saving = signal(false);
  readonly message = signal('');
  readonly added = signal('');
  readonly neighbors = computed(() =>
    this.draft() ? catalogMatches(this.draft()!, this.catalog() ?? []) : [],
  );
  readonly duplicate = computed(() => this.neighbors().some((n) => n.duplicate));
  readonly inBounds = computed(() => {
    const d = this.draft();
    return !!d && Number.isFinite(d.lat) && Number.isFinite(d.lng) && insideCity(this.city().bbox, d);
  });
  readonly valid = computed(() => {
    const d = this.draft();
    return (
      d &&
      !!this.catalog() &&
      !this.duplicate() &&
      d.name.trim().length > 0 &&
      d.name.length <= 120 &&
      this.inBounds() &&
      this.evidence().trim().length >= 3 &&
      this.urlOK() &&
      this.reviewed() &&
      (this.city().id > 0 || this.activate()) &&
      !this.saving() &&
      !this.busy()
    );
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.requests.unsubscribe());
  }

  ngOnInit() {
    this.brands.set(suggestedBrands(this.city().slug).join(', '));
    if (this.city().id < 0) this.sample();
  }

  sample() {
    if (this.busy() || this.saving() || this.draft()) return;
    this.cancel();
    this.filter.set('all');
    this.query.set('');
    this.reading.set(true);
    this.requests.add(
      this.http
        .get<DiscoverySample | null>(root + '/sample', { params: { city: this.city().slug } })
        .subscribe({
          next: (batch) => {
            this.reading.set(false);
            if (!batch) {
              this.message.set('noSample');
              return;
            }
            this.expanded.set(true);
            this.brands.set(batch.brands.join(', '));
            this.searchBrands = batch.brands;
            this.scanned.set(batch.scannedAt.slice(0, 16).replace('T', ' ') + ' UTC');
            this.google.set(batch.google);
            this.leads.set(batch.leads ?? []);
            this.hits.set(batch.hits);
            this.enabled.set({
              osm: batch.sources.includes('osm'),
              overture: batch.sources.includes('overture'),
              wikidata: batch.sources.includes('wikidata'),
              foursquare: batch.sources.includes('foursquare'),
              alltheplaces: batch.sources.includes('alltheplaces'),
            });
            this.states.set(
              Object.fromEntries(
                batch.sources.map((s) => [s, batch.hits.filter((h) => h.source === s).length]),
              ),
            );
            this.refreshCatalog();
          },
          error: () => {
            this.reading.set(false);
            this.message.set('noSample');
          },
        }),
    );
  }

  compare() {
    if (this.busy() || this.saving() || this.draft()) return;
    this.message.set('');
    this.comparing.set(true);
    this.requests.add(
      this.http.post<DiscoveryStats>(root + '/compare', { city: this.city().slug }).subscribe({
        next: (stats) => {
          this.google.set(stats);
          this.comparing.set(false);
        },
        error: (e: HttpErrorResponse) => {
          this.comparing.set(false);
          this.message.set(e.status === 429 ? 'quota' : 'googleError');
        },
      }),
    );
  }

  toggle(source: DiscoverySource) {
    if (this.busy() || this.saving() || this.draft()) return;
    this.cancel();
    this.enabled.update((e) => ({ ...e, [source]: !e[source] }));
  }
  compareArchive(source: 'foursquare' | 'alltheplaces' = 'foursquare') {
    if (
      !this.scanned() ||
      this.busy() ||
      this.saving() ||
      this.draft() ||
      this.states()[source] !== undefined
    )
      return;
    this.enabled.update((prev) => ({ ...prev, [source]: true }));
    this.scan(source);
  }
  findBranches() {
    if (!this.canRun() || this.draft() || !this.branchNames().length || !this.hits().length) return;
    this.beforeBranches.set(this.hits());
    this.searchBrands = this.branchNames();
    this.filter.set('all');
    this.query.set('');
    for (const s of sources.filter((s) => this.enabled()[s])) this.scan(s);
  }
  readonly canRun = computed(
    () => sources.some((s) => this.enabled()[s]) && !this.saving() && !this.busy() && !this.badWords(),
  );
  cancel() {
    this.confirming.set('');
    this.requests.unsubscribe();
    this.requests = new Subscription();
    this.states.set({});
    this.beforeBranches.set(null);
    this.filter.set('all');
    this.reading.set(false);
    this.comparing.set(false);
    this.scanned.set('');
    this.leads.set([]);
    this.google.set(null);
    this.hits.set([]);
    this.osmStale.set(false);
    this.catalogBusy.set(false);
    this.catalogError.set(false);
    this.catalog.set(null);
    this.edit(null);
    this.added.set('');
  }
  run() {
    if (!this.canRun()) return;
    this.cancel();
    this.query.set('');
    this.filter.set('all');
    this.searchBrands = this.expanded() ? this.words() : undefined;
    this.refreshCatalog();
    for (const source of sources.filter((s) => this.enabled()[s])) this.scan(source);
  }
  retry(source: DiscoverySource) {
    if (this.busy() || this.saving() || this.draft() || this.states()[source] !== 'failed') return;
    this.scan(source);
  }
  private scan(source: DiscoverySource) {
    this.states.update((s) => ({ ...s, [source]: 'loading' }));
    const request =
      source === 'overture' || source === 'foursquare'
        ? fetchArchive(source, this.city().bbox, this.searchBrands)
        : this.http
            .post<DiscoveryHit[]>(
              root + '/search',
              {
                city: this.city().slug,
                source,
                ...(this.searchBrands ? { brands: this.searchBrands } : {}),
              },
              { observe: 'response' },
            )
            .pipe(
              map((response) => {
                if (source === 'osm') this.osmStale.set(response.headers.get('X-OSM-Cache') === 'STALE');
                if (!Array.isArray(response.body)) throw new Error('Invalid search response');
                return response.body;
              }),
            );
    this.requests.add(
      request.subscribe({
        next: (rows) => {
          const unique = [...new Map(rows.map((h) => [sourceKey(h), h])).values()];
          this.hits.update((prev) => [
            ...new Map([...prev, ...unique].map((h) => [sourceKey(h), h])).values(),
          ]);
          this.states.update((s) => ({
            ...s,
            [source]: this.hits().filter((h) => h.source === source).length,
          }));
        },
        error: () => this.states.update((s) => ({ ...s, [source]: 'failed' })),
      }),
    );
  }
  refreshCatalog() {
    this.catalogBusy.set(true);
    this.catalogError.set(false);
    this.catalog.set(null);
    this.requests.add(
      this.http.get<CatalogEntry[]>(root + '/catalog', { params: { city: this.city().slug } }).subscribe({
        next: (rows) => {
          this.catalog.set(rows);
          this.catalogBusy.set(false);
        },
        error: () => {
          this.catalogBusy.set(false);
          this.catalogError.set(true);
        },
      }),
    );
  }
  readonly confirming = signal('');
  readonly isConfirmed = (place: CatalogEntry, key: string) => (place.confirmed ?? '').split(',').includes(key);
  /** Attaches an open-data record, with its hours and contacts, to a place that is already on the map. */
  confirm(hit: DiscoveryHit, place: CatalogEntry) {
    const key = sourceKey(hit);
    if (this.confirming()) return;
    this.confirming.set(key);
    this.message.set('');
    this.requests.add(
      this.http
        .post(root + '/confirm', { city: this.city().slug, placeId: place.id, candidate: hit })
        .subscribe({
          next: () => {
            this.confirming.set('');
            this.catalog.update((rows) =>
              (rows ?? []).map((row) =>
                row.id === place.id && !this.isConfirmed(row, key)
                  ? { ...row, confirmed: [row.confirmed, key].filter(Boolean).join(',') }
                  : row,
              ),
            );
          },
          error: (e: HttpErrorResponse) => {
            this.confirming.set('');
            this.message.set(e.status === 409 ? 'taken' : 'saveError');
          },
        }),
    );
  }
  edit(hit: DiscoveryHit | null) {
    if (hit) this.added.set('');
    this.draft.set(hit ? { ...hit } : null);
    this.activate.set(false);
    this.evidence.set('');
    this.reviewUrl.set('');
    this.reviewed.set(false);
    this.message.set('');
  }
  change(patch: Partial<DiscoveryHit>) {
    this.draft.update((d) => (d ? { ...d, ...patch } : null));
    this.activate.set(false);
    this.reviewed.set(false);
  }
  publish() {
    if (!this.valid()) return;
    this.saving.set(true);
    this.message.set('');
    const city = this.city().slug;
    const payload = {
      city,
      candidate: this.draft(),
      evidence: this.evidence(),
      reviewUrl: this.reviewUrl().trim() || undefined,
      reviewed: true,
      activate: this.activate(),
      neighbors: this.neighbors().map((n) => n.place.id),
    };
    this.requests.add(
      this.http.post<CatalogEntry & { cityId?: number }>(root + '/add', payload).subscribe({
        next: (place) => {
          this.catalog.update((rows) => [...(rows ?? []), place]);
          this.config.cities.update((list) =>
            place.cityId
              ? [...list, { ...this.city(), id: place.cityId, spots: 1 }]
              : list.map((c) => (c.slug === city ? { ...c, spots: c.spots + 1 } : c)),
          );
          this.added.set(place.name);
          this.edit(null);
          this.saving.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          this.reviewed.set(false);
          if (err.status === 409) {
            this.edit(null);
            this.message.set('changed');
            this.refreshCatalog();
          } else this.message.set('saveError');
        },
      }),
    );
  }
}
