import { computed, Injectable, signal } from '@angular/core';
import { matchesPlace, type PlaceSummary } from '@kebabarium/shared';
import { shownRating } from '../place/rating';

export const GOOD_RATING = 4.5;

/** What the visitor is looking for. The list, the map and the random pick all follow it. */
@Injectable()
export class PlacesFilter {
  readonly query = signal('');
  readonly good = signal(false);
  readonly district = signal<string | null>(null);
  readonly chain = signal<number | null>(null);
  readonly active = computed(() => !!this.query().trim() || this.good() || this.district() !== null || this.chain() !== null);

  reset(): void {
    this.query.set('');
    this.good.set(false);
    this.district.set(null);
    this.chain.set(null);
  }

  apply(places: PlaceSummary[]): PlaceSummary[] {
    if (!this.active()) return places;
    const query = this.query().trim();
    return places.filter(p =>
      p.status !== 'dead' &&
      (this.district() === null || p.district === this.district()) &&
      (this.chain() === null || p.chainId === this.chain()) &&
      (!this.good() || (shownRating(p)?.value ?? 0) >= GOOD_RATING) &&
      (!query || matchesPlace(p, query)));
  }
}
