import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { PlaceDetail } from '@kebabarium/shared';
import { provideTestI18n } from '../core/testing';
import { ConfigStore } from '../core/config.store';
import { monogram } from '../ninja/monogram';
import { PlaceCardComponent } from './place-card.component';
import { VisitStore } from './visit.store';
import { reviewTime } from '../ui/time';

const detail = (extra: Partial<PlaceDetail> = {}): PlaceDetail => ({
  id: 3, name: 'Кебаб-Шеф Сихів', lat: 49.79, lng: 24.05, district: 'Сихівський', address: 'просп. 1', status: 'open', deadReason: null,
  movedToPlaceId: null, chainId: 1, chainName: 'Кебаб-Шеф', logoUrl: null, score: 4.5, ourScore: 4.6, ourCount: 5, googleRating: 4.4,
  googleRatingCount: 388, googleAttribution: true, reviewCount: 393, chainScore: 4.4, chainSpots: 2, facts: null, nearby: [], branches: [], movedFrom: [], movedTo: null,
  reviews: [
    { id: 'r1', source: 'ours', author: 'marta_k', stars: 5, text: '<b>x</b> о 2 ночі рятує', placeId: 3, placeName: 'Кебаб-Шеф Сихів', createdAt: '2026-11-06T10:00:00Z' },
    { id: 'e1', source: 'google', author: 'Taras', authorUrl: 'https://maps.google.com/u', stars: 4, text: 'ok', placeId: 3, placeName: 'Кебаб-Шеф Сихів', createdAt: '2026-11-05T10:00:00Z' },
  ],
  ...extra,
});

describe('logo monogram', () => {
  it('uses the brand initials, skipping generic words', () => {
    expect(monogram('Кебаб-Шеф Сихів')).toBe('ШС');
    expect(monogram('Шаурма на Коновальця')).toBe('К');
    expect(monogram('Doner')).toBe('D');
  });
});

describe('PlaceCardComponent', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideTestI18n()] });
    http = TestBed.inject(HttpTestingController);
  });

  function open(extra: Partial<PlaceDetail> = {}, id = 3) {
    const f = TestBed.createComponent(PlaceCardComponent);
    f.componentRef.setInput('placeId', id);
    f.detectChanges();
    http.expectOne('/api/places/' + id).flush(detail({ id, ...extra }));
    f.detectChanges();
    return f;
  }

  it('links to Google Maps and appends the next page of reviews', () => {
    const f = open({ hasMoreReviews: true, googleMapsUrl: 'https://www.google.com/maps/' });
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('.heading a')!.getAttribute('href')).toBe('https://www.google.com/maps/');
    el.querySelector<HTMLButtonElement>('.next')!.click();
    http.expectOne('/api/places/3?limit=50&offset=2').flush(detail({ reviews: [{ ...detail().reviews[0]!, id: 'r3' }] }));
    f.detectChanges();
    expect(el.querySelectorAll('.rv')).toHaveLength(3);
    expect(el.querySelector('.next')).toBeNull();
  });

  it('shows the name, the address with its city and review text as plain text', () => {
    TestBed.inject(ConfigStore).cities.set([{ id: 1, slug: 'lviv', name: 'Львів', nameEn: 'Lviv', center: { lat: 49.832, lng: 24.022 }, zoom: 12.4, bbox: [23.9, 49.76, 24.13, 49.9], spots: 1 }]);
    const el: HTMLElement = open().nativeElement;
    expect(el.querySelector('h1')!.textContent).toBe('Кебаб-Шеф Сихів');
    expect(el.querySelector('.address')!.textContent).toBe('просп. 1, Львів');
    expect(el.querySelector('.rv p')!.textContent).toContain('<b>x</b>');
    expect(el.querySelector('.rv p b')).toBeNull();
    expect(el.querySelector('.src-google')!.textContent).toContain('Google');
    const when = el.querySelector('.rv time') as HTMLTimeElement;
    expect(when.dateTime).toBe('2026-11-06T10:00:00Z');
    expect(when.textContent!.trim()).toBe(reviewTime('2026-11-06T10:00:00Z', 'uk').short);
  });

  it('shows what the map already knows while the rest is loading', () => {
    const f = TestBed.createComponent(PlaceCardComponent);
    f.componentRef.setInput('placeId', 3);
    f.componentRef.setInput('summary', { ...detail(), rank: 1 });
    f.detectChanges();
    expect(f.nativeElement.querySelector('h1').textContent).toBe('Кебаб-Шеф Сихів');
    expect(f.nativeElement.querySelector('.royal').textContent).toContain('Король шаурми');
    http.expectOne('/api/places/3').flush(null, { status: 503, statusText: 'Down' });
    f.detectChanges();
    expect(f.nativeElement.querySelector('h1')).toBeTruthy();
    expect(f.nativeElement.querySelector('[role=alert]').textContent).toContain('не завантажилися');
  });

  it('rates inside the card and remembers a trip only after asking for the route', () => {
    const f = open();
    const el: HTMLElement = f.nativeElement;
    const visits = TestBed.inject(VisitStore);
    const going = vi.spyOn(visits, 'going').mockImplementation(() => {});
    el.querySelector<HTMLButtonElement>('.rate')!.click();
    f.detectChanges();
    expect(el.querySelector('kb-review-form')).toBeTruthy();
    expect(going).not.toHaveBeenCalled();
    const route = el.querySelector<HTMLAnchorElement>('.go')!;
    route.addEventListener('click', e => e.preventDefault());
    route.click();
    expect(going).toHaveBeenCalledOnce();
  });

  it('keeps our rating and Google apart and puts the route before the reviews', () => {
    const f = TestBed.createComponent(PlaceCardComponent);
    f.componentRef.setInput('placeId', 3);
    f.detectChanges();
    http.expectOne('/api/places/3').flush(detail({ ourScore: null, ourCount: 0 }));
    f.detectChanges();
    const el: HTMLElement = f.nativeElement;
    expect([...el.querySelectorAll('.scores > div')].map(x => x.textContent!.replace(/\s+/g, ' ').trim())).toEqual(['Google4,4388 оцінок', 'нашіоціни першим']);
    expect(el.querySelector('.cta')!.compareDocumentPosition(el.querySelector('.revs')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(el.textContent).not.toContain('4,5');
  });

  it('shows confirmed hours, contacts and their source', () => {
    const f = TestBed.createComponent(PlaceCardComponent);
    f.componentRef.setInput('placeId', 3);
    f.detectChanges();
    http.expectOne('/api/places/3').flush(detail({ facts: { hours: '24/7', phone: '+380501112233', website: 'https://www.kebab.example/menu', social: null,
      sources: [{ source: 'osm', url: 'https://www.openstreetmap.org/node/1', checkedAt: '2026-12-28T00:00:00Z' }] } }));
    f.detectChanges();
    expect(f.nativeElement.querySelector('kb-place-facts').textContent).toContain('Відчинено цілодобово');
    const facts: HTMLElement = f.nativeElement.querySelector('kb-place-facts[part=contacts]');
    expect(facts.querySelector('a[href="tel:+380501112233"]')).toBeTruthy();
    expect(facts.textContent).toContain('kebab.example');
    expect(facts.querySelector('small')!.textContent).toContain('OpenStreetMap');
  });

  it('continues to a nearby place without leaving the map', () => {
    const f = TestBed.createComponent(PlaceCardComponent);
    f.componentRef.setInput('placeId', 3);
    f.detectChanges();
    const picked: number[] = [];
    f.componentInstance.pick.subscribe(id => picked.push(id));
    http.expectOne('/api/places/3').flush(detail({ nearby: [{ ...detail(), id: 9, distanceM: 1200, walkMin: 15 }] }));
    f.detectChanges();
    const link: HTMLAnchorElement = f.nativeElement.querySelector('kb-place-links a');
    expect(link.getAttribute('href')).toBe('/lviv/place/9');
    expect(link.textContent).toContain('1,2 км');
    link.click();
    expect(picked).toEqual([9]);
  });

  it('does not claim to know the opening hours', () => {
    expect(open().nativeElement.querySelector('kb-place-facts').textContent).toContain('Години роботи ще невідомі');
  });

  it('tells a missing place from a lost connection', () => {
    const f = TestBed.createComponent(PlaceCardComponent);
    f.componentRef.setInput('placeId', 3);
    f.detectChanges();
    http.expectOne('/api/places/3').flush(null, { status: 404, statusText: 'Not Found' });
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('Такого закладу немає');
    const closed = vi.fn();
    f.componentInstance.closed.subscribe(closed);
    f.nativeElement.querySelector('.card button').click();
    expect(closed).toHaveBeenCalledOnce();
    expect(f.nativeElement.textContent).not.toContain('Спробувати ще');
    f.componentInstance.refresh();
    f.detectChanges();
    http.expectOne('/api/places/3').flush(null, { status: 503, statusText: 'Down' });
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('Спробувати ще');
  });

  it('formats review times in the app language, whatever the <html lang> attribute says at the time', () => {
    const before = document.documentElement.lang;
    document.documentElement.lang = 'en'; // seen on prod during the first render while the UI was Ukrainian
    try {
      const f = TestBed.createComponent(PlaceCardComponent);
      f.componentRef.setInput('placeId', 3);
      f.detectChanges();
      http.expectOne('/api/places/3').flush(detail({ reviews: [detail().reviews[1]!] }));
      f.detectChanges();
      const old = '2024-03-19T10:00:00Z';
      expect(f.componentInstance.when(old).short).toBe(reviewTime(old, 'uk').short);
      expect((f.nativeElement.querySelector('.rv time') as HTMLElement).textContent!.trim()).toBe(reviewTime('2026-11-05T10:00:00Z', 'uk').short);
    } finally {
      document.documentElement.lang = before;
    }
  });

  it('shows where a closed place moved to', () => {
    const f = TestBed.createComponent(PlaceCardComponent);
    f.componentRef.setInput('placeId', 12);
    f.detectChanges();
    http.expectOne('/api/places/12').flush(detail({ id: 12, status: 'dead', deadReason: 'moved', movedTo: { id: 1, name: 'Шаурма на Коновальця' } }));
    f.detectChanges();
    expect(f.nativeElement.querySelector('.status')!.textContent).toContain('переїхали: Шаурма на Коновальця');
    expect(f.nativeElement.querySelector('.rate')).toBeNull();
  });
});
