import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlSegment } from '@angular/router';
import type { PlaceSummary } from '@kebabarium/shared';
import { cityOrPlace } from '../app.routes';
import { ConfigStore } from '../core/config.store';
import { provideTestI18n } from '../core/testing';
import { HomePage } from './home.page';

const place = (id: number, extra: Partial<PlaceSummary> = {}): PlaceSummary => ({
  id, name: `P${id}`, lat: 49.83, lng: 24.02, district: 'Галицький', address: null, status: 'open', deadReason: null, movedToPlaceId: null,
  chainId: null, chainName: null, logoUrl: null, score: 4.5, ourScore: null, ourCount: 0, googleRating: 4.6, googleRatingCount: 10,
  googleAttribution: true, reviewCount: 10, rank: id, ...extra,
});

describe('city and place address', () => {
  const match = (url: string) => {
    const m = cityOrPlace(url.split('/').map(p => new UrlSegment(p, {})));
    return m && Object.fromEntries(Object.entries(m.posParams!).map(([k, v]) => [k, v.path]));
  };
  it('is one screen for both and nothing else', () => {
    expect(match('lviv')).toEqual({ city: 'lviv' });
    expect(match('lviv/place/7')).toEqual({ city: 'lviv', id: '7' });
    expect(match('lviv/menu/7')).toBeNull();
    expect(match('lviv/place')).toBeNull();
    expect(match('lviv/place/7/more')).toBeNull();
  });
});

describe('HomePage', () => {
  afterEach(() => vi.unstubAllGlobals());
  async function open(id?: string, extra: Record<string, string> = {}) {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideTestI18n()] })
      .overrideComponent(HomePage, { set: { template: '' } });
    await TestBed.compileComponents();
    const cfg = TestBed.inject(ConfigStore);
    vi.spyOn(cfg, 'load').mockResolvedValue();
    cfg.cities.set([{ id: 1, slug: 'lviv', name: 'Львів', nameEn: 'Lviv', center: { lat: 49.832, lng: 24.022 }, zoom: 12.4, bbox: [23.9, 49.76, 24.13, 49.9], spots: 1 }]);
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(HomePage);
    f.componentRef.setInput('city', 'lviv');
    if (id) f.componentRef.setInput('id', id);
    for (const k in extra) f.componentRef.setInput(k, extra[k]);
    f.detectChanges();
    f.componentInstance.places.set([1, 2, 3].map(n => place(n)).concat(place(20, { chainId: 7, chainName: 'Шеф' })));
    f.detectChanges();
    return { f, page: f.componentInstance, go };
  }

  it('gives an opened place its own address and one step back to the city', async () => {
    const { f, page, go } = await open();
    page.select(2);
    expect(go).toHaveBeenLastCalledWith(['/', 'lviv', 'place', 2], { replaceUrl: false });
    f.detectChanges();
    expect(page.entry()).toBe(false);
    page.select(3);
    expect(go).toHaveBeenLastCalledWith(['/', 'lviv', 'place', 3], { replaceUrl: true });
    page.closePlace();
    expect(go).toHaveBeenLastCalledWith(['/', 'lviv'], { replaceUrl: true });
    expect(page.selectedId()).toBeNull();
  });

  it('opens straight on a place from a search engine and can start with rating it', async () => {
    const { page } = await open('2', { review: '1' });
    expect(page.selectedId()).toBe(2);
    expect(page.selected()?.name).toBe('P2');
    expect(page.entry()).toBe(true);
    expect(page.boot.shown()).toBe(true);
    expect(page.rating()).toBe(0);
  });

  it('shows only the ten best with the top open, and the filter result with a search', async () => {
    const { f, page } = await open();
    page.go('top');
    expect(page.mapPlaces().map(p => p.id)).toEqual([1, 2, 3]);
    page.openGroup({ rank: 1, id: 7, name: 'Шеф', value: 4.6, kind: 'chains' });
    f.detectChanges();
    expect(page.mapPlaces().map(p => p.id)).toEqual([20]);
    expect(page.layout.isOpen('list')).toBe(true);
    page.select(1);
    expect(page.mapPlaces().map(p => p.id)).toEqual([20, 1]);
  });

  it('rates the open place, or asks which one first', async () => {
    const { page } = await open();
    page.go('rate');
    expect(page.choosing()).toBe(true);
    page.pick(3);
    expect(page.selectedId()).toBe(3);
    expect(page.rating()).toBe(0);
    page.closePlace();
    page.go('map');
    expect(page.choosing()).toBe(false);
    page.select(1);
    expect(page.rating()).toBeNull();
    page.go('rate');
    expect(page.selectedId()).toBe(1);
    expect(page.rating()).toBe(0);
  });
});
