import { TestBed } from '@angular/core/testing';
import type { PlaceSummary } from '@kebabarium/shared';
import { provideTestI18n } from '../core/testing';
import { ListPanel } from './list.panel';
import { PlacesFilter } from './places.filter';

const place = (id: number, extra: Partial<PlaceSummary> = {}): PlaceSummary => ({
  id, name: `P${id}`, lat: 49.83, lng: 24.02, district: 'Галицький', address: null, status: 'open', deadReason: null, movedToPlaceId: null,
  chainId: null, chainName: null, logoUrl: null, score: 4.5, ourScore: null, ourCount: 0, googleRating: 4.6, googleRatingCount: 10,
  googleAttribution: true, reviewCount: 10, rank: id, ...extra,
});
const city = [
  place(1), place(2, { googleRating: 4.1, district: 'Сихівський' }), place(3, { googleRating: null, ourScore: 4.9, ourCount: 1, chainId: 7, chainName: 'Шеф' }),
  place(4, { status: 'dead' }), place(5, { googleRating: null, score: 5, address: 'вулиця Зелена, 5' }), place(6, { status: 'closed_temp' }),
];

describe('PlacesFilter', () => {
  const filter = new PlacesFilter();
  const ids = () => filter.apply(city).map(p => p.id);
  beforeEach(() => filter.reset());

  it('changes nothing until something is chosen', () => {
    expect(filter.active()).toBe(false);
    filter.query.set('  ');
    expect(filter.apply(city)).toBe(city);
  });
  it('trusts only a real rating, never a calculated one', () => {
    filter.good.set(true);
    expect(ids()).toEqual([1, 3, 6]);
  });
  it('combines the search with a district and a chain', () => {
    filter.query.set('зелена');
    expect(ids()).toEqual([5]);
    filter.reset();
    filter.district.set('Сихівський');
    expect(ids()).toEqual([2]);
    filter.reset();
    filter.chain.set(7);
    expect(ids()).toEqual([3]);
    filter.district.set('Сихівський');
    expect(ids()).toEqual([]);
  });
});

describe('ListPanel', () => {
  it('counts working and closed places honestly, orders by rank and says when nothing fits', () => {
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
    TestBed.configureTestingModule({ providers: [provideTestI18n(), PlacesFilter] });
    const f = TestBed.createComponent(ListPanel);
    f.componentRef.setInput('places', city);
    f.componentRef.setInput('results', [...city].reverse());
    f.componentRef.setInput('cityName', 'Львів');
    f.detectChanges();
    const names = () => [...f.nativeElement.querySelectorAll('.who b')].map((b: HTMLElement) => b.textContent);
    expect(names()).toEqual(['P1', 'P2', 'P3', 'P5', 'P6']);
    expect(f.nativeElement.querySelector('.count').textContent).toContain('Працюють: 4, тимчасово зачинені: 1');
    f.componentRef.setInput('results', []);
    f.detectChanges();
    expect(f.nativeElement.querySelector('.none').textContent).toContain('Нічого не знайшли');
  });
});
