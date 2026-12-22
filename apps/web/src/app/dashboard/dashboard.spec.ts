import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { CityStats, PlaceSummary } from '@kebabarium/shared';
import { provideTestI18n } from '../core/testing';
import { DockComponent } from '../nav/dock.component';
import { NavbarComponent } from '../nav/navbar.component';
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

describe('navbar view switch', () => {
  beforeEach(() => {
    localStorage.removeItem('kb.view');
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
  });

  it('switches between the 3D map and the dashboard', () => {
    TestBed.configureTestingModule({ providers: [provideTestI18n()] });
    const f = TestBed.createComponent(NavbarComponent);
    f.detectChanges();
    const btn = (v: string) => f.nativeElement.querySelector(`[data-view="${v}"]`) as HTMLButtonElement;
    expect(btn('3d').getAttribute('aria-pressed')).toBe('true');
    btn('dash').click();
    f.detectChanges();
    expect(TestBed.inject(ViewStore).view()).toBe('dash');
    expect(btn('dash').getAttribute('aria-pressed')).toBe('true');
  });

  it('opens and closes the chat from a labelled button next to Nearby', () => {
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
    TestBed.configureTestingModule({ providers: [provideTestI18n()] });
    const layout = TestBed.inject(LayoutStore);
    const f = TestBed.createComponent(NavbarComponent);
    f.detectChanges();
    const chat = f.nativeElement.querySelector('[data-chat]') as HTMLButtonElement;
    expect(chat.textContent).toContain('Чат');
    expect(chat.getAttribute('aria-pressed')).toBe('false');
    chat.click();
    f.detectChanges();
    expect(layout.isOpen('chat')).toBe(true);
    expect(chat.getAttribute('aria-pressed')).toBe('true');
    chat.click();
    expect(layout.isOpen('chat')).toBe(false);
  });

  it('starts nearby from the main action and keeps reviews in the top bar', () => {
    TestBed.configureTestingModule({ providers: [provideTestI18n()] });
    const dock = TestBed.createComponent(DockComponent);
    const nav = TestBed.createComponent(NavbarComponent);
    const near = vi.fn();
    const review = vi.fn();
    dock.componentInstance.near.subscribe(near);
    nav.componentInstance.review.subscribe(review);
    dock.detectChanges();
    nav.detectChanges();
    const button = dock.nativeElement.querySelector('.fab') as HTMLButtonElement;
    expect(button.textContent).toContain('Поруч');
    button.click();
    button.dispatchEvent(new MouseEvent('click', {shiftKey:true}));
    expect(near.mock.calls).toEqual([[false],[true]]);
    nav.nativeElement.querySelector('[data-review]').click();
    expect(review).toHaveBeenCalledOnce();
  });

  it('launches Cut Kebab from the dock and keeps it accessible from other phone sheets', () => {
    window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {} })) as never;
    TestBed.configureTestingModule({ providers: [provideTestI18n()] });
    const layout = TestBed.inject(LayoutStore);
    const f = TestBed.createComponent(DockComponent);
    f.componentRef.setInput('showGame', true);
    f.detectChanges();
    const launch = () => f.nativeElement.querySelector('.arcade') as HTMLButtonElement | null;
    launch()!.click();
    f.detectChanges();
    expect(layout.isOpen('cut')).toBe(true);
    expect(launch()).toBeNull();
    layout.open('lb');
    f.detectChanges();
    expect(launch()?.textContent).toContain('Cut Kebab');
    launch()!.click();
    expect(layout.isOpen('lb')).toBe(false);
    expect(layout.isOpen('cut')).toBe(true);
    layout.collapse('cut');
    f.detectChanges();
    expect(launch()?.textContent).toContain('Cut Kebab');
  });

  it('keeps the chat out of the bottom dock (it lives in the navbar)', () => {
    window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as never; // phone: every panel collapsed
    TestBed.configureTestingModule({ providers: [provideTestI18n()] });
    const f = TestBed.createComponent(DockComponent);
    f.detectChanges();
    const pills = [...f.nativeElement.querySelectorAll('.pills .chip')].map((b) => (b as HTMLElement).textContent!.trim());
    expect(pills.some((p) => p.includes('Чат'))).toBe(false);
    expect(pills.length).toBe(2);
  });

  it('hides the dock pills on a phone while a sheet is open, so they never cover it', () => {
    window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as never;
    TestBed.configureTestingModule({ providers: [provideTestI18n()] });
    const layout = TestBed.inject(LayoutStore);
    const f = TestBed.createComponent(DockComponent);
    f.detectChanges();
    expect(f.nativeElement.querySelector('.pills')).not.toBeNull();
    layout.open('chat');
    f.detectChanges();
    expect(f.nativeElement.querySelector('.pills')).toBeNull();
    expect(f.nativeElement.querySelector('.fab')).not.toBeNull();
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
