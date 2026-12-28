import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { City, PlaceSummary } from '@kebabarium/shared';
import { By } from '@angular/platform-browser';
import { StageComponent } from '../ninja/stage.component';
import { MapComponent } from './map.component';
import { provideTestI18n } from '../core/testing';
import { MAP_PROVIDER_FACTORY } from './map-provider';
import { FakeMapProvider } from './testing';
import { wrapBase, wrapScale, wrapWidth } from './wrap-layer';
import { wrapMesh } from './wrap-mesh';
import { atlasHeight, atlasInstances, atlasLeader, atlasWidth, useOverview } from './wrap-overview';
import { layoutMarkers, markerOrder } from './markers';

const city: City = { id: 1, slug: 'lviv', name: 'Львів', nameEn: 'Lviv', center: { lat: 49.832, lng: 24.022 }, zoom: 12.4, bbox: [23.9, 49.76, 24.13, 49.9], spots: 2 };
const place = (id: number, score: number | null, extra: Partial<PlaceSummary> = {}): PlaceSummary => ({
  id, name: `P${id}`, lat: 49.83 + id * 0.01, lng: 24.02, district: null, address: null, status: 'open', deadReason: null, movedToPlaceId: null,
  chainId: null, chainName: null, logoUrl: null, score, ourScore: score, ourCount: 1, googleRating: null, googleRatingCount: null,
  googleAttribution: false, reviewCount: 0, ...extra,
});

describe('3D wraps and compact markers', () => {
  it('keeps the cached models inside the texture and preserves all rating states', () => {
    const instances = atlasInstances();
    expect(instances.length).toBe(75*8);
    const scores = new Set<number>();
    for (let i = 0; i < instances.length; i += 8) {
      expect(instances[i]).toBeGreaterThan(0);
      expect(instances[i]).toBeLessThan(atlasWidth);
      expect(instances[i+1]).toBeGreaterThan(0);
      expect(instances[i+1]).toBeLessThan(atlasHeight);
      scores.add(instances[i+4]!);
    }
    expect([...scores]).toEqual([4.5, 2, -1, -2, Math.fround(4.7)]);
    expect(instances[atlasLeader*8+4]).toBe(4.5);
  });

  it('uses cheaper drawing during movement and restores detail up close', () => {
    expect(useOverview(300,false,false)).toBe(true);
    expect(useOverview(30,false,true)).toBe(true);
    expect(useOverview(15,true,true)).toBe(true);
    expect(useOverview(15,false,true)).toBe(true);
    expect(useOverview(15,false,false)).toBe(true);
    expect(useOverview(7,false,true)).toBe(true);
    expect(useOverview(6,false,true)).toBe(false);
    expect(useOverview(6,true,true)).toBe(true);
    expect(useOverview(9,false,false)).toBe(false);
    expect(useOverview(10,false,false)).toBe(true);
    expect(useOverview(4,true,true)).toBe(false);
  });
  it('builds complete triangles with finite positions, colors and material IDs', () => {
    const mesh = wrapMesh();
    expect(mesh.length).toBeGreaterThan(0);
    expect(mesh.length % 21).toBe(0);
    expect(mesh.every(Number.isFinite)).toBe(true);
  });

  it('keeps both ears and paws mirrored in front of the wrap', () => {
    const mesh = wrapMesh();
    for (const part of [7, 8, 9, 14, 15]) {
      const left: number[] = [], right: number[] = [];
      for (let i = 0; i < mesh.length; i += 7) {
        if (mesh[i + 6] !== part) continue;
        const x = mesh[i]!;
        (x < 0 ? left : right).push(Math.abs(x), mesh[i + 1]!, mesh[i + 2]!);
      }
      expect(left.length).toBeGreaterThan(0);
      expect(left).toEqual(right);
    }
  });

  it('gives the best wraps more height and keeps closed spots small', () => {
    expect(wrapScale(place(1,5))).toBeGreaterThan(wrapScale(place(2,4)));
    expect(wrapScale(place(2,4))).toBeGreaterThan(wrapScale(place(3,3)));
    expect(wrapScale(place(1,5,{status:'dead'}))).toBeLessThan(wrapScale(place(2,null)));
  });

  it('limits city clutter and gives dense maps the same street-scale mascots', () => {
    expect(wrapBase(12.4, 300)).toBeLessThan(wrapBase(12.4, 20));
    expect(wrapBase(15, 300)).toBeGreaterThan(wrapBase(13, 300));
    expect(wrapBase(18, 300)).toBe(wrapBase(21, 20));
    const height = (p: PlaceSummary) => wrapWidth(p, 30, .5, false) * wrapScale(p);
    expect(height(place(1, 4.8))).toBeGreaterThan(1.4 * height(place(2, 4)));
    expect(wrapWidth(place(1, 5), 56, 1.8, true)).toBeLessThan(82);
  });

  it('retains the same 2D group when its leader crosses the viewport',()=>{
    const group=layoutMarkers([place(1,5),place(2,4)],p=>({x:p.id*20-25,y:p.id*20-25}),390,600,false);
    expect(group.map(m=>m.ids)).toEqual([[1,2]]);
  });

  it('keeps all 300 spots across row boundaries without losing the selected one', () => {
    const spots = Array.from({length:300},(_,i) => place(i+1,4));
    const ordered = markerOrder(spots,300,new Set());
    const markers = layoutMarkers(ordered,p => ({x:p.id%20*30,y:48+Math.floor(p.id/20)*23}),800,600,true);
    expect(markers[0]?.place.id).toBe(300);
    expect(markers.length).toBeLessThan(300);
    expect(new Set(markers.flatMap(m => m.ids)).size).toBe(300);
  });
});

describe('MapComponent', () => {
  let fixture: ComponentFixture<MapComponent>;
  let fake: FakeMapProvider;

  beforeEach(async () => {
    fake = new FakeMapProvider();
    TestBed.configureTestingModule({ providers: [provideTestI18n(), { provide: MAP_PROVIDER_FACTORY, useValue: async () => fake }] });
    fixture = TestBed.createComponent(MapComponent);
    fixture.componentRef.setInput('columns', true);
    fixture.componentRef.setInput('city', city);
    fixture.componentRef.setInput('places', [place(1, 4.8), place(2, 3.1), place(3, null)]);
    fixture.componentRef.setInput('providerKind', 'maplibre');
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('keeps the skyline flight independent of marker projection',async()=>{
    const perspective=vi.spyOn(fake,'setPerspective').mockImplementation(()=>fake.fireMove());
    fixture.componentRef.setInput('columns',false);
    fixture.detectChanges();
    fixture.componentRef.setInput('columns',true);
    fixture.detectChanges();
    perspective.mockClear();
    await fixture.componentInstance.focus(place(1,4.8),0,0);
    fixture.detectChanges();
    expect(fake.z).toBe(15.5);
    expect(perspective).not.toHaveBeenCalled();
  });

  it('keeps live NPCs out of the legacy renderer and forwards dimming', async () => {
    expect(fake.places).toEqual([]);
    expect(fixture.componentInstance.hasNinjas()).toBe(true);
    fixture.componentRef.setInput('dimmed', new Set([2]));
    fixture.detectChanges();
    await fixture.whenStable();
    expect([...fake.dimmed]).toEqual([2]);
  });

  it('keeps a cluster anchored past the viewport edge and ignores subpixel zoom jitter',()=>{
    const el=fixture.nativeElement.querySelector('.kb-map-canvas');
    Object.defineProperties(el,{clientWidth:{value:400},clientHeight:{value:600}});
    let x=20, gap=32;
    fake.z=12;
    fake.project=c=>({x:x+(c.lng>24.1?gap:0),y:200});
    fixture.componentRef.setInput('places',[place(1,4,{rank:1}),place(2,4,{rank:2,lng:24.2})]);
    fixture.detectChanges();
    x=-25; gap=34; fake.fireMove();
    expect(fixture.componentInstance.ninjas().map(n=>n.ids)).toEqual([[1,2]]);
    expect(fixture.componentInstance.ninjas()[0]?.x).toBe(-25);
    gap=42; fake.fireMove();
    expect(fixture.componentInstance.ninjas().map(n=>n.ids)).toEqual([[1],[2]]);
  });

  it('keeps groups stable when screen distances change with perspective during a pan',()=>{
    const el=fixture.nativeElement.querySelector('.kb-map-canvas');
    Object.defineProperties(el,{clientWidth:{value:400},clientHeight:{value:600}});
    let gap=20;
    Object.assign(fake,{groupingPlane:()=> (c:{lng:number})=>({x:c.lng>24.1?25:0,y:200})});
    fake.project=c=>({x:100+(c.lng>24.1?gap:0),y:gap*2});
    fixture.componentRef.setInput('places',[place(1,4,{rank:1}),place(2,4,{rank:2,lng:24.2})]);
    fixture.detectChanges();
    for(gap of [20,52,19,48]){
      fake.fireMove();
      expect(fixture.componentInstance.ninjas().map(n=>[n.ids,n.y])).toEqual([[[1,2],gap*2]]);
    }
  });

  it('shows all six neighbouring wraps at street scale without dropping any picker IDs',()=>{
    const el=fixture.nativeElement.querySelector('.kb-map-canvas');
    Object.defineProperties(el,{clientWidth:{value:400},clientHeight:{value:600}});
    fake.z=17;
    fake.project=()=>({x:180,y:250});
    fixture.componentRef.setInput('places',Array.from({length:6},(_,i)=>place(i+1,4)));
    fixture.detectChanges();
    expect(fixture.componentInstance.ninjas()[0]?.ids).toHaveLength(6);
    expect(new Set(fixture.componentInstance.figures().map(a=>a.place.id)).size).toBe(6);
  });

  it('projects NPCs during the camera callback and bounds their screen size', () => {
    const el=fixture.nativeElement.querySelector('.kb-map-canvas');
    Object.defineProperties(el,{clientWidth:{value:800},clientHeight:{value:2000}});
    fixture.componentRef.setInput('places',[place(2,4)]);
    fixture.detectChanges();
    const sizes=[9,12,12.5,13,19].map(z=>{
      fake.z=z;
      fake.fireMove();
      return fixture.componentInstance.ninjas()[0]!.size;
    });
    expect(sizes).toEqual([42,46,50.5,55,158]);
  });

  it('only mounts lightweight mascots on an explicit compatibility fallback', () => {
    const el = fixture.nativeElement.querySelector('.kb-map-canvas');
    Object.defineProperties(el, {clientWidth:{value:800},clientHeight:{value:2000}});
    fixture.componentRef.setInput('places', [place(2,4)]);
    fixture.detectChanges();
    const stage:StageComponent = fixture.debugElement.query(By.directive(StageComponent)).componentInstance;
    stage.lightweight.set(false);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('.kb-npc');
    expect(button.querySelector('kb-ninja')).toBeNull();
    stage.lightweight.set(true);
    fixture.detectChanges();
    expect(button.querySelector('kb-ninja')).toBeTruthy();
  });

  it('draws all NPCs once and keeps them when rankings change', () => {
    const el = fixture.nativeElement.querySelector('.kb-map-canvas');
    Object.defineProperties(el, {clientWidth:{value:800},clientHeight:{value:2000}});
    const update = (rank:number) => {
      fixture.componentRef.setInput('places', [place(118,4.9,{ rank, name:'Fermali Tantuni', lat:49.86 }), place(2,3.1)]);
      fixture.detectChanges();
    };
    update(10);
    expect(fake.places).toEqual([]);
    expect(fixture.componentInstance.ninjas().map(n => n.place.id)).toEqual([118,2]);
    const button = fixture.nativeElement.querySelector('.kb-npc');
    expect(button.textContent).toContain('FT');
    const picked = vi.fn();
    fixture.componentInstance.placeClick.subscribe(picked);
    button.click();
    expect(picked).toHaveBeenCalledWith(118);
    fake.clickMap({lat:49.862,lng:24.02});
    expect(picked).toHaveBeenCalledTimes(2);
    fake.z=15;
    fixture.componentInstance.refreshLabels();
    expect(fixture.componentInstance.proximity()).toBe(1);
    fixture.componentRef.setInput('places', [place(118,4.9,{rank:1,lat:49.86}),place(49,4.8,{rank:2,lat:49.862})]);
    fixture.detectChanges();
    expect(button.querySelector('.tagline').textContent).toContain('+1');
    // The champion stands alone in front of its neighbours.
    expect(fixture.componentInstance.figures().map(a=>a.place.id)).toEqual([118]);
    button.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.picker()?.items.map(p => p.id)).toEqual([118,49]);
    update(11);
    expect(fixture.componentInstance.ninjas().flatMap(n => n.ids)).toEqual([118,2]);
    expect(fake.places).toEqual([]);
  });

  it('keeps every member reachable while limiting large previews to three real wraps',()=>{
    const el = fixture.nativeElement.querySelector('.kb-map-canvas');
    Object.defineProperties(el, {clientWidth:{value:390},clientHeight:{value:2000}});
    const rows=[1,2,3,4,5].map(id=>place(id,5-id*.3,{rank:id,lat:49.86+id*.0007,lng:24.02}));
    fixture.componentRef.setInput('places',rows);
    fixture.componentRef.setInput('dimmed',new Set([1,2]));
    fixture.detectChanges();
    expect(fixture.componentInstance.figures().map(a=>a.place.id)).toEqual([3,4,5]);
    expect(fixture.nativeElement.querySelector('.pill').textContent.trim()).toBe('5');
    const picked=vi.fn();
    fixture.componentInstance.placeClick.subscribe(picked);
    fake.clickMap({lat:49.865,lng:24.02});
    fixture.detectChanges();
    const choices=fixture.nativeElement.querySelectorAll('.kb-pick button');
    expect(choices.length).toBe(5);
    expect(choices[0].querySelector('kb-ninja')).toBeTruthy();
    choices[0].click();
    expect(picked).toHaveBeenCalledWith(1);
  });

  it('keeps places clickable when the WebGL canvas loses its context', () => {
    const el = fixture.nativeElement.querySelector('.kb-map-canvas');
    Object.defineProperties(el, { clientWidth: { value: 800 }, clientHeight: { value: 2000 } });
    const event = new Event('webglcontextlost', {cancelable:true});
    fixture.nativeElement.querySelector('kb-stage canvas').dispatchEvent(event);
    fixture.detectChanges();
    expect(event.defaultPrevented).toBe(true);
    expect(fake.places).toEqual([]);
    const picked = vi.fn();
    fixture.componentInstance.placeClick.subscribe(picked);
    fixture.nativeElement.querySelector('.kb-pin').click();
    expect(picked).toHaveBeenCalledWith(1);
  });

  it('emits placeClick and mapClick', () => {
    const placeSpy = vi.fn();
    const mapSpy = vi.fn();
    fixture.componentInstance.placeClick.subscribe(placeSpy);
    fixture.componentInstance.mapClick.subscribe(mapSpy);
    fake.clickPlace(2);
    fake.clickMap({ lat: 1, lng: 2 });
    expect(placeSpy).toHaveBeenCalledWith(2);
    expect(mapSpy).toHaveBeenCalledWith({ lat: 1, lng: 2 });
  });

  it('names only the champion and shows other ratings with their own numbers', () => {
    const el = fixture.nativeElement.querySelector('.kb-map-canvas');
    Object.defineProperties(el, { clientWidth: { value: 1200 }, clientHeight: { value: 2000 } });
    fixture.componentRef.setInput('quip', 'Спробуєш відібрати?');
    fixture.componentRef.setInput('places', [
      place(4, 4.7, { rank: 1, lat: 49.92, lng: 24.05, googleRating: 4.9, googleRatingCount: 800 }),
      place(5, 5, { rank: 2, lat: 49.97, lng: 24.05 }),
    ]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.tagline')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('.tagline').textContent).toContain('P4 ★ 4,9 Google');
    expect(fixture.nativeElement.querySelector('.pill').textContent).toContain('5,0');
    expect(fixture.nativeElement.querySelector('.kb-quip').textContent).toBe('Спробуєш відібрати?');
  });

  it('numbers the places of the top instead of naming the champion', () => {
    const el = fixture.nativeElement.querySelector('.kb-map-canvas');
    Object.defineProperties(el, { clientWidth: { value: 1200 }, clientHeight: { value: 2000 } });
    fixture.componentRef.setInput('numbered', true);
    fixture.componentRef.setInput('places', [place(4, 4.7, { rank: 1, lat: 49.92 }), place(5, 5, { rank: 2, lat: 49.97 })]);
    fixture.detectChanges();
    expect([...fixture.nativeElement.querySelectorAll('.tagline')].map((e: HTMLElement) => e.textContent!.trim())).toEqual(['№ 1 ★ 4,7', '№ 2 ★ 5,0']);
  });

  it('moves the open place from the map to its card and leaves its name on the ground', () => {
    const el = fixture.nativeElement.querySelector('.kb-map-canvas');
    Object.defineProperties(el, { clientWidth: { value: 1200 }, clientHeight: { value: 2000 } });
    fixture.componentRef.setInput('places', [place(4, 4.7, { lat: 49.92 }), place(5, 5, { lat: 49.97 })]);
    fixture.componentRef.setInput('selected', 4);
    fixture.detectChanges();
    expect(fixture.componentInstance.ninjas().map(n => n.place.id)).toEqual([5]);
    expect(fixture.nativeElement.querySelector('.tag.here').textContent.trim()).toBe('P4');
    fixture.componentRef.setInput('selected', null);
    fixture.detectChanges();
    expect(fixture.componentInstance.ninjas()).toHaveLength(2);
    expect(fixture.nativeElement.querySelector('.tag.here')).toBeNull();
  });

  describe('places at one spot', () => {
    const at = { lat: 49.87, lng: 24.023 };
    const court = () => [place(1, 4.8), place(10, 3.9, at), place(11, 4.4, at), place(12, null, { lat: at.lat + 0.00002, lng: at.lng })];
    const pickNames = () => [...fixture.nativeElement.querySelectorAll('.kb-pick button')].map((b: HTMLElement) => b.querySelector('.nm')?.textContent?.trim());

    beforeEach(async () => {
      fixture.componentRef.setInput('places', court());
      fixture.componentRef.setInput('groupLabel', (n: number) => `${n} here`);
      fixture.detectChanges();
      await fixture.whenStable();
    });

    it('draws them apart on a plate around the real spot', () => {
      fixture.componentInstance.refreshLabels();
      expect(new Set(fixture.componentInstance.figures().map(a => a.x + ' ' + a.y)).size).toBe(fixture.componentInstance.figures().length);
      expect(fake.plates).toHaveLength(1);
      expect(fake.plates[0]!.center.lat).toBeCloseTo(at.lat, 4);
    });

    it('zoomed out, a click lists every place of the spot to choose from', () => {
      const spy = vi.fn();
      fixture.componentInstance.placeClick.subscribe(spy);
      fake.clickPlace(10);
      fixture.detectChanges();
      expect(spy).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('.kb-pick-h').textContent).toContain('3 here');
      expect(pickNames()).toEqual(['P11', 'P10', 'P12']);
      (fixture.nativeElement.querySelectorAll('.kb-pick button')[2] as HTMLElement).click();
      fixture.detectChanges();
      expect(spy).toHaveBeenCalledWith(12);
      expect(fixture.nativeElement.querySelector('.kb-pick')).toBeNull();
    });

    it('a click on the map or Escape closes the list', () => {
      fake.clickPlace(11);
      fixture.detectChanges();
      fake.clickMap({ lat: 1, lng: 2 });
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.kb-pick')).toBeNull();
      fake.clickPlace(11);
      fixture.detectChanges();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.kb-pick')).toBeNull();
    });

    it('zoomed in, where the columns stand apart, a click opens the place right away', () => {
      fake.scale = 1;
      const spy = vi.fn();
      fixture.componentInstance.placeClick.subscribe(spy);
      fake.clickPlace(10);
      fixture.detectChanges();
      expect(spy).toHaveBeenCalledWith(10);
      expect(fixture.nativeElement.querySelector('.kb-pick')).toBeNull();
    });
  });

  it('switches to clickable markers at true coordinates and back to columns', () => {
    const el = fixture.nativeElement.querySelector('.kb-map-canvas');
    Object.defineProperties(el, { clientWidth: { value: 800 }, clientHeight: { value: 2000 } });
    fixture.componentRef.setInput('columns', false);
    fixture.detectChanges();
    expect(fake.places).toEqual([]);
    expect(fake.pitch()).toBe(0);
    const pick = vi.fn();
    fixture.componentInstance.placeClick.subscribe(pick);
    fixture.nativeElement.querySelector('.kb-pin').click();
    expect(pick).toHaveBeenCalledWith(1);
    fixture.componentRef.setInput('columns', true);
    fixture.detectChanges();
    expect(fixture.componentInstance.ninjas()).toHaveLength(3);
    expect(fixture.nativeElement.querySelector('.kb-pin')).toBeNull();
  });

  it('zooms into a cluster then lists coincident places at street level', () => {
    const el = fixture.nativeElement.querySelector('.kb-map-canvas');
    Object.defineProperties(el, { clientWidth: { value: 400 }, clientHeight: { value: 2000 } });
    fixture.componentRef.setInput('columns', false);
    fixture.componentRef.setInput('places', [place(1, 4), place(2, null, { lat: 49.84 })]);
    fixture.detectChanges();
    const cluster = fixture.nativeElement.querySelector('.kb-pin.cluster');
    cluster.click();
    expect(fake.flights[0]?.zoom).toBeCloseTo(14.4);
    fake.z = 16;
    cluster.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.kb-pick button').length).toBe(2);
  });

  it('starts columns only when asked to grow', () => {
    expect(fake.grown).toBe(false);
    fixture.componentInstance.grow();
    expect(fake.grown).toBe(true);
  });
});
