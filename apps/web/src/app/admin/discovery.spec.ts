import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type City, type DiscoveryHit } from '@kebabarium/shared';
import { provideTestI18n } from '../core/testing';
import { DiscoveryTab } from './discovery.tab';
import { AdminPage } from './admin.page';

const lviv: City = {
  slug: 'lviv',
  id: 1,
  name: 'Львів',
  nameEn: 'Lviv',
  zoom: 12,
  center: { lat: 49.83, lng: 24.01 },
  spots: 3,
  bbox: [23.9, 49.76, 24.13, 49.9],
};
const hit: DiscoveryHit = {
  source: 'osm',
  ref: 'node/42',
  name: 'Я ♥ Кебаб',
  category: 'kebab',
  address: 'Test 2',
  lat: 49.83,
  lng: 24.01,
};
const existing = { ...hit, id: 7, name: 'I Love Kebab', status: 'hidden', sourceKey: null };
const root = '/api/admin/discover';

describe('discovery', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), provideTestI18n()],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  function start() {
    const f = TestBed.createComponent(DiscoveryTab);
    f.componentRef.setInput('city', lviv);
    f.detectChanges();
    f.nativeElement.querySelector('[data-source=overture]').click();
    f.detectChanges();
    f.nativeElement.querySelector('[data-run]').click();
    f.detectChanges();
    return f;
  }
  it('compares both sources, flags conflicting house numbers and reloads after a concurrent import', () => {
    const stop = vi.fn();
    vi.stubGlobal('Worker', class {
      onmessage!: (event: { data: unknown }) => void;
      terminate = stop;
      postMessage(box: number[]) {
        expect(box).toEqual(lviv.bbox);
        this.onmessage({ data: [{ ...hit, name: 'I Love Kebab', source: 'overture', ref: 'overture-id', address: 'Test 4' }] });
      }
    });
    try {
      const f = TestBed.createComponent(DiscoveryTab);
      f.componentRef.setInput('city', lviv);
      f.detectChanges();
      const tab = f.componentInstance;
      tab.run();
      http.expectOne(root + '/catalog?city=lviv').flush([]);
      http.expectOne(root + '/search').flush([hit]);
      f.detectChanges();
      expect(stop).toHaveBeenCalledOnce();
      expect(tab.counts().check).toBe(2);
      expect(f.nativeElement.textContent).toContain('Різні номери будинків');
      tab.edit(hit);
      tab.evidence.set('Site visit');
      tab.reviewed.set(true);
      tab.change({lat: 0});
      expect(tab.valid()).toBeFalsy();
      expect(tab.reviewed()).toBe(false);
      tab.change({lat: hit.lat});
      tab.reviewed.set(true);
      tab.publish();
      http.expectOne(root + '/add').flush({}, {status: 409, statusText: 'Conflict'});
      http.expectOne(root + '/catalog?city=lviv').flush([existing]);
      expect(tab.counts().known).toBe(1);
      expect(tab.draft()).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('shows hidden name matches, leaves unrelated branches reviewable and requires proof and confirmation', () => {
    const f = start(),
      el = f.nativeElement;
    http.expectOne(root + '/catalog?city=lviv').flush([existing]);
    const scan = http.expectOne(root + '/search');
    expect(scan.request.body).toEqual({ city: 'lviv', source: 'osm' });
    scan.flush([hit, hit, { ...hit, name: 'Royal Kebab', ref: 'node/43' }]);
    f.detectChanges();
    expect(el.querySelectorAll('article')).toHaveLength(2);
    expect(el.textContent).toContain('I Love Kebab');
    expect(el.textContent).toContain('приховано');
    expect(el.querySelectorAll('[data-review]')).toHaveLength(1);
    el.querySelector('[data-review]').click();
    f.detectChanges();
    const add = el.querySelector('[data-add]');
    expect(add.disabled).toBe(true);
    const proof = el.querySelector('[data-proof]');
    proof.value = 'Site visit';
    proof.dispatchEvent(new Event('input'));
    f.detectChanges();
    expect(add.disabled).toBe(true);
    el.querySelector('[data-confirm]').click();
    f.detectChanges();
    expect(add.disabled).toBe(false);
    add.click();
    add.click();
    const save = http.expectOne(root + '/add');
    expect(save.request.body).toMatchObject({
      evidence: 'Site visit',
      neighbors: [7],
      reviewed: true,
      candidate: { ref: 'node/43' },
    });
    save.flush({ ...existing, id: 8, name: 'Royal Kebab', status: 'open', sourceKey: 'osm:node/43' });
    f.detectChanges();
    expect(f.componentInstance.counts().known).toBe(2);
    expect(el.querySelector('[data-review]')).toBeNull();
  });
  it('confirms a known place with an open-data record once', () => {
    const f = start(),
      el = f.nativeElement;
    http.expectOne(root + '/catalog?city=lviv').flush([{ ...existing, status: 'open' }]);
    http.expectOne(root + '/search').flush([{ ...hit, facts: { hours: 'Mo-Su 10:00-22:00' } }]);
    f.detectChanges();
    expect(el.textContent).toContain('Mo-Su 10:00-22:00');
    const button = () => el.querySelector('[data-confirm-source]');
    button().click();
    button().click();
    const save = http.expectOne(root + '/confirm');
    expect(save.request.body).toMatchObject({ city: 'lviv', placeId: 7, candidate: { ref: 'node/42', facts: { hours: 'Mo-Su 10:00-22:00' } } });
    save.flush({ placeId: 7 });
    f.detectChanges();
    expect(button()).toBeNull();
    expect(el.textContent).toContain('Підтверджено цим джерелом');
  });
  it('keeps successful results through a provider failure and blocks publication without the catalogue', () => {
    const f = start();
    http.expectOne(root + '/catalog?city=lviv').flush(null, { status: 503, statusText: 'error' });
    http.expectOne(root + '/search').flush([hit]);
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-review]')).toBeNull();
    f.componentInstance.refreshCatalog();
    http.expectOne(root + '/catalog?city=lviv').flush([]);
    f.componentInstance.toggle('wikidata');
    f.componentInstance.run();
    http.expectOne(root + '/catalog?city=lviv').flush([]);
    const feeds = http.match(root + '/search');
    feeds[0]!.flush([hit]);
    feeds[1]!.flush(null, { status: 503, statusText: 'error' });
    f.detectChanges();
    expect(f.componentInstance.states()).toEqual({ osm: 1, wikidata: 'failed' });
    expect(f.nativeElement.querySelector('[data-review]')).toBeTruthy();
    f.nativeElement.querySelector('[data-retry]').click();
    const retry = http.expectOne(root + '/search');
    expect(retry.request.body.source).toBe('wikidata');
    retry.flush([]);
    expect(f.componentInstance.states()).toEqual({ osm: 1, wikidata: 0 });
    expect(f.componentInstance.hits()).toEqual([hit]);
  });
  it('labels a stale OSM result and clears the warning for the next search', () => {
    const f = start();
    http.expectOne(root + '/catalog?city=lviv').flush([]);
    http.expectOne(root + '/search').flush([hit], { headers: { 'X-OSM-Cache': 'STALE' } });
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('попередню вибірку');
    f.componentInstance.cancel();
    expect(f.componentInstance.osmStale()).toBe(false);
  });
  it('compares the private sample with archived hits without rerunning Google or publishing', () => {
    const archive = { ...hit, source: 'foursquare', ref: 'abcdef012345678901234567', version: '2025-02-06' };
    vi.stubGlobal('Worker', class {
      onmessage!: (event: {data: unknown}) => void;
      terminate() {}
      postMessage(data: unknown) {
        expect(data).toEqual({ box: lviv.bbox, brands: ['LAFA'] });
        const far = {...archive, ref: 'abcdef012345678901234568', lat: hit.lat + 0.002};
        this.onmessage({ data: [archive, far, far] });
      }
    });
    try {
      const f = TestBed.createComponent(DiscoveryTab);
      f.componentRef.setInput('city', { ...lviv, slug: 'lutsk', id: -1 });
      f.detectChanges();
      http.expectOne(root + '/sample?city=lutsk').flush({
        sources: ['osm'], hits: [hit], brands: ['LAFA'], scannedAt: '2026-12-21T18:00:00Z',
        google: { total: 74, queries: [], calls: 17 }
      });
      http.expectOne(root + '/catalog?city=lutsk').flush([]);
      f.detectChanges();
      f.nativeElement.querySelector('[data-archive]').click();
      f.detectChanges();
      expect(f.componentInstance.states()).toEqual({ osm: 1, foursquare: 2 });
      expect(f.componentInstance.isolated()?.size).toBe(1);
      expect(f.componentInstance.google()?.total).toBe(74);
      expect(f.nativeElement.querySelector('[data-archive]')).toBeNull();
      expect(f.nativeElement.textContent).toContain('архівні дані');
    } finally { vi.unstubAllGlobals(); }
  });
  it('retains the baseline, compares branches and opens a scoped directory check', () => {
    const f = TestBed.createComponent(DiscoveryTab);
    f.componentRef.setInput('city',{...lviv,id:-2,slug:'ternopil',name:'Тернопіль'});
    f.detectChanges();
    http.expectOne(root+'/sample?city=ternopil').flush({
      sources:['osm'], hits:[hit], brands:[], scannedAt:'2026-12-21T18:00:00Z',
      google:{total:77,queries:[],calls:18}
    });
    http.expectOne(root+'/catalog?city=ternopil').flush([]);
    f.detectChanges();
    const el=f.nativeElement;
    el.querySelector('[data-atp]').click();
    const first=http.expectOne(root+'/search');
    expect(first.request.body.source).toBe('alltheplaces');
    first.flush([]);
    f.detectChanges();
    el.querySelector('[data-branches]').click();
    const feeds=http.match(root+'/search');
    expect(feeds).toHaveLength(2);
    for(const req of feeds){
      expect(req.request.body.brands).toContain('Хан');
      req.flush(req.request.body.source==='osm'?[hit,{...hit,name:'ХАН',ref:'node/123',lat:hit.lat+0.005}]:[]);
    }
    f.detectChanges();
    expect(f.componentInstance.branchResults()?.keys.size).toBe(1);
    expect(f.componentInstance.branchResults()?.distant).toBe(1);
    expect(f.componentInstance.google()?.total).toBe(77);
    for(const mode of ['branches','distant']){
      el.querySelector('[data-branch-filter='+mode+']').click();
      f.detectChanges();
      expect(f.componentInstance.visible().map(r=>r.hit.name)).toEqual(['ХАН']);
      el.querySelector('[data-branch-filter='+mode+']').click();
      f.detectChanges();
      expect(f.componentInstance.visible()).toHaveLength(2);
    }
    el.querySelectorAll('[data-verify]')[1].click();
    f.detectChanges();
    expect(el.querySelector('kb-aggregator-check details').open).toBe(true);
    const anchor=el.querySelector('kb-aggregator-check a[href*="google.com"]');
    expect(new URL(anchor.href).searchParams.get('q')).toContain('site:choiceqr.com Тернопіль ХАН');
    expect(anchor.rel).toContain('noreferrer');
  });
  it('opens a private preview without live searches and requires separate city activation', () => {
    const f = TestBed.createComponent(DiscoveryTab);
    f.componentRef.setInput('city',{...lviv,slug:'lutsk',id:-1});
    f.detectChanges();
    http.expectOne(root+'/sample?city=lutsk').flush({
      sources:['osm'],hits:[{...hit,extra:'brand'}],brands:['LAFA'],scannedAt:'2026-12-21T18:00:00Z',
      google:{total:74,queries:[],calls:17}
    });
    http.expectOne(root+'/catalog?city=lutsk').flush([]);
    f.detectChanges();
    const tab=f.componentInstance;
    expect(tab.counts().check).toBe(1);
    expect(f.nativeElement.textContent).toContain('74');
    tab.edit(hit);
    tab.evidence.set('Site visit');
    tab.reviewed.set(true);
    expect(tab.valid()).toBeFalsy();
    tab.activate.set(true);
    expect(tab.valid()).toBe(true);
    tab.edit(null);
    tab.run();
    http.expectOne(root+'/catalog?city=lutsk').flush([]);
    const lookup=http.expectOne(root+'/search');
    expect(lookup.request.body.brands).toEqual(['LAFA']);
    lookup.flush([]);
  });
  it('cancels outstanding requests when the selected city changes', async () => {
    localStorage.removeItem('kb.admin.city');
    const f = TestBed.createComponent(AdminPage);
    f.detectChanges();
    http.expectOne('/api/config').flush({ mapProvider: 'maplibre' });
    http.expectOne('/api/cities').flush([lviv, { ...lviv, id: 2, slug: 'lutsk', name: 'Луцьк' }]);
    await new Promise((r) => setTimeout(r));
    f.componentInstance.tab.set('discover');
    f.detectChanges();
    const el = f.nativeElement;
    el.querySelector('[data-source=overture]').click();
    f.detectChanges();
    el.querySelector('[data-run]').click();
    f.detectChanges();
    const request = http.expectOne(root + '/search');
    const catalog = http.expectOne(root + '/catalog?city=lviv');
    f.componentInstance.pickCity('lutsk');
    f.detectChanges();
    expect(request.cancelled && catalog.cancelled).toBe(true);
    expect(el.querySelector('h2').textContent).toContain('Луцьк');
    localStorage.removeItem('kb.admin.city');
  });
});
