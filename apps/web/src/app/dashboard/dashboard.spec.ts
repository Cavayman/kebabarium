import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { CityStats, PlaceSummary } from '@kebabarium/shared';
import { provideTestI18n } from '../core/testing';
import { DockComponent } from '../nav/dock.component';
import { LayoutStore } from '../state/layout.store';
import { ViewStore } from '../state/view.store';
import { DashboardView } from './dashboard.view';

const place = (id: number, extra: Partial<PlaceSummary> = {}): PlaceSummary => ({
  id, name: `P${id}`, lat: 49.83, lng: 24.02, district: 'Галицький', address: null, status: 'open', deadReason: null, movedToPlaceId: null,
  chainId: null, chainName: null, logoUrl: null, score: 4.5, ourScore: null, ourCount: 0, googleRating: 4.5, googleRatingCount: 10,
  googleAttribution: true, reviewCount: 10, rank: null, ...extra,
});
const stats: CityStats = { city: 'Львів', spots: 3, reviews: 120, open: 3, dead: 0, lastSyncAt: new Date(Date.now() - 5 * 60e3).toISOString() };

describe('ViewStore', () => {
  beforeEach(() => localStorage.removeItem('kb.view'));

  it('starts in 3D even with a saved legacy view and after using the dashboard', () => {
    localStorage.setItem('kb.view', 'map');
    TestBed.configureTestingModule({});
    const v = TestBed.inject(ViewStore);
    expect(v.view()).toBe('3d');
    v.set('dash');
    expect(v.view()).toBe('dash');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    expect(TestBed.inject(ViewStore).view()).toBe('3d');
  });
});

describe('DockComponent', () => {
  function dock() {
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideTestI18n()] });
    const f = TestBed.createComponent(DockComponent);
    f.detectChanges();
    const active = () => { f.detectChanges(); return (f.nativeElement.querySelector('[aria-current=page]') as HTMLElement | null)?.dataset['section'] ?? null; };
    return { f, active, layout: TestBed.inject(LayoutStore) };
  }

  it('always offers the same five sections and reports the chosen one', () => {
    const { f } = dock();
    const chosen: string[] = [];
    f.componentInstance.go.subscribe(s => chosen.push(s));
    const buttons = [...f.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    expect(buttons.map(b => b.textContent!.trim())).toEqual(['Мапа', 'Топ', 'Оцінити', 'Друзі', 'Гра']);
    buttons.forEach(b => b.click());
    expect(chosen).toEqual(['map', 'top', 'rate', 'friends', 'game']);
  });

  it('marks where the visitor is', () => {
    const { f, active, layout } = dock();
    expect(active()).toBe('map');
    layout.open('lb');
    expect(active()).toBe('top');
    for (const id of ['groups', 'chat', 'feed'] as const) { layout.open(id); expect(active()).toBe('friends'); }
    layout.open('cut');
    expect(active()).toBe('game');
    f.componentRef.setInput('rating', true);
    expect(active()).toBe('rate');
    f.componentRef.setInput('rating', false);
    TestBed.inject(ViewStore).set('dash');
    expect(active()).toBeNull();
  });
});

describe('DashboardView', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideTestI18n()] });
    http = TestBed.inject(HttpTestingController);
  });

  function render(places: PlaceSummary[]) {
    const f = TestBed.createComponent(DashboardView);
    f.componentRef.setInput('city', 'lviv');
    f.componentRef.setInput('cityName', 'Львова');
    f.componentRef.setInput('places', places);
    f.componentRef.setInput('stats', stats);
    f.detectChanges();
    http.expectOne((r) => r.url === '/api/cities/lviv/feed' && r.params.get('limit') === '6').flush({
      items: [{ id: 'g1', source: 'google', author: 'Ira', stars: 5, text: 'топ', placeId: 2, placeName: 'P2', createdAt: new Date().toISOString() }],
      threadsStatus: 'ok',
      now: new Date().toISOString(),
    });
    f.detectChanges();
    return f;
  }

  it('shows the headline numbers, the top in ranking order and the fresh reviews', () => {
    const f = render([place(1, { score: 5.0, reviewCount: 3, rank: 2 }), place(2, { score: 4.7, reviewCount: 900, rank: 1 }), place(3, { score: null })]);
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('[data-kpi="spots"]')!.textContent).toContain('3');
    expect(el.querySelector('[data-kpi="reviews"]')!.textContent!.replace(/\s/g, '')).toContain('913');
    expect([...el.querySelectorAll('.top li .nm')].map((e) => e.textContent!.trim())).toEqual(['P2', 'P1']);
    expect(el.querySelector('.fresh')!.textContent).toContain('топ');
  });

  it('opens a place from the top list', () => {
    const f = render([place(2, { score: 4.7, reviewCount: 900, rank: 1 })]);
    const picked: number[] = [];
    f.componentInstance.pick.subscribe((id) => picked.push(id));
    (f.nativeElement.querySelector('.top li') as HTMLElement).click();
    expect(picked).toEqual([2]);
  });

  it('draws one histogram bar per score band, with the count in its tooltip', () => {
    const f = render([place(1, { score: 4.8, rank: 1 }), place(2, { score: 4.9, rank: 2 }), place(3, { score: 3.1, rank: 3 })]);
    const bars = [...f.nativeElement.querySelectorAll('.hist .bar')] as HTMLElement[];
    expect(bars.length).toBe(7);
    expect(bars.at(-1)!.getAttribute('title')).toContain('2');
  });
});
