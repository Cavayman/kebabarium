import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { FeedItem, LeaderboardRow, PlaceSummary } from '@kebabarium/shared';
import { provideTestI18n } from '../core/testing';
import { FeedPanel } from './feed.panel';
import { LeaderboardPanel } from './leaderboard.panel';
import { reviewTime } from '../ui/time';

const spot = (id: number, extra: Partial<PlaceSummary> = {}): PlaceSummary => ({
  id, name: 'На Мангал', lat: 49.83, lng: 24.02, district: 'Галицький', address: `вулиця Зелена, ${id}, Львів, Львівська область, Україна, 79000`, status: 'open', deadReason: null, movedToPlaceId: null,
  chainId: null, chainName: null, logoUrl: null, score: 4.5, ourScore: null, ourCount: 0, googleRating: 4.8, googleRatingCount: 2096, googleAttribution: true, reviewCount: 2096, ...extra,
});

describe('panels', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideTestI18n()] });
    http = TestBed.inject(HttpTestingController);
  });

  function top(places: PlaceSummary[]) {
    const f = TestBed.createComponent(LeaderboardPanel);
    f.componentRef.setInput('city', 'lviv');
    f.componentRef.setInput('cityName', 'Львова');
    f.componentRef.setInput('places', places);
    f.detectChanges();
    return f;
  }
  const tab = (f: { nativeElement: HTMLElement }, text: string) => ([...f.nativeElement.querySelectorAll('[role=tab]')] as HTMLElement[]).find(b => b.textContent!.includes(text))!;

  it('lists the ten best in the server order, with the source and number of ratings', () => {
    const f = top([...Array.from({ length: 12 }, (_, i) => spot(20 + i, { rank: 12 - i })), spot(50, { rank: null, googleRating: 5 })]);
    const rows = [...f.nativeElement.querySelectorAll('kb-place-row')] as HTMLElement[];
    expect(rows).toHaveLength(10);
    expect(rows.map(r => r.querySelector('.no')!.textContent)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
    expect(rows[0]!.textContent).toContain('вулиця Зелена, 31');
    expect(rows[0]!.textContent).toContain('Король шаурми');
    expect(rows[1]!.querySelector('.score')!.textContent!.replace(/\s/g, '')).toBe('4,8Google2096');
    expect(f.nativeElement.querySelector('.why').textContent).toContain('кількість відгуків');
    const picked: number[] = [];
    f.componentInstance.pick.subscribe(id => picked.push(id));
    rows[1]!.querySelector('button')!.click();
    expect(picked).toEqual([30]);
  });

  it('opens the places of a chain and does not present a failure as an empty list', () => {
    const f = top([]);
    tab(f, 'Мережі').click();
    f.detectChanges();
    const request = () => http.expectOne((r) => r.url === '/api/cities/lviv/leaderboard' && r.params.get('kind') === 'chains');
    request().flush(null, { status: 503, statusText: 'Down' });
    f.detectChanges();
    expect(f.nativeElement.textContent).not.toContain('Ще немає оцінок');
    f.nativeElement.querySelector('[role=alert] button').click();
    f.detectChanges();
    const chain: LeaderboardRow = { rank: 1, id: 7, name: 'Кебаб-Шеф', value: 4.8, kind: 'chains' };
    request().flush([chain]);
    f.detectChanges();
    expect(f.nativeElement.querySelector('[role=alert]')).toBeNull();
    const opened = vi.fn();
    f.componentInstance.group.subscribe(opened);
    f.nativeElement.querySelector('button.group').click();
    expect(opened).toHaveBeenCalledWith(chain);
  });

  it('asks the API for Google-only items when the Google filter is chosen', () => {
    vi.useFakeTimers();
    const f = TestBed.createComponent(FeedPanel);
    f.componentRef.setInput('city', 'lviv');
    f.detectChanges();
    http.expectOne((r) => r.url === '/api/cities/lviv/feed' && r.params.get('source') === 'all').flush({ items: [], threadsStatus: 'ok', now: '' });
    const google = [...f.nativeElement.querySelectorAll('.seg button')].find((b: HTMLElement) => b.textContent?.includes('Google')) as HTMLElement;
    google.click();
    f.detectChanges();
    http.expectOne((r) => r.url === '/api/cities/lviv/feed' && r.params.get('source') === 'google').flush({ items: [], threadsStatus: 'ok', now: '' });
    vi.useRealTimers();
  });

  it('types new items in one by one and announces drops for places', async () => {
    vi.useFakeTimers();
    const f = TestBed.createComponent(FeedPanel);
    const drops: unknown[] = [];
    f.componentInstance.drop.subscribe((d) => drops.push(d));
    f.componentRef.setInput('city', 'lviv');
    f.detectChanges();
    const item = (id: string, stars: number, placeId: number | null): FeedItem => ({
      id, source: 'ours', author: 'oleg', stars, text: 'смачно', placeId, placeName: 'P', createdAt: '2026-11-06T10:00:00.000Z', emoji: '🤤',
    });
    http.expectOne(() => true).flush({ items: [], threadsStatus: 'ok', now: '2026-11-06T09:00:00.000Z' });
    const changed = vi.fn();
    f.componentInstance.ratingsChanged.subscribe(changed);
    vi.advanceTimersByTime(20000);
    http.expectOne((r) => r.params.get('since') === '2026-11-06T09:00:00.000Z').flush({ items: [item('r2', 5, 1), item('r1', 2, null)], threadsStatus: 'ok', now: '' });
    f.detectChanges();
    expect(f.nativeElement.querySelector('.typing')).not.toBeNull();
    expect(changed).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1200);
    f.detectChanges();
    expect(f.nativeElement.querySelectorAll('.msg:not(.typing)').length).toBe(1);
    vi.advanceTimersByTime(5000);
    f.detectChanges();
    expect(f.nativeElement.querySelectorAll('.msg:not(.typing)').length).toBe(2);
    expect(drops).toEqual([{ placeId: 1, stars: 5, caption: 'oleg поставив 5★' }]);
    const when = f.nativeElement.querySelector('.msg:not(.typing) time') as HTMLTimeElement;
    expect(when.dateTime).toBe('2026-11-06T10:00:00.000Z');
    expect(when.textContent!.trim()).toBe(reviewTime('2026-11-06T10:00:00.000Z', 'uk').short);
    expect(when.title).toBe(reviewTime('2026-11-06T10:00:00.000Z', 'uk').full);
    vi.useRealTimers();
  });
});
