import type { City, PlaceSummary } from '@kebabarium/shared';
import type { LngLat, MapProvider, PlacesOptions, Plate } from './map-provider';

/** In-memory MapProvider for unit tests: 1 m = `scale` px, projection is a flat grid around the city centre. */
export class FakeMapProvider implements MapProvider {
  places: PlaceSummary[] = [];
  dimmed = new Set<number>();
  plates: Plate[] = [];
  grown = false;
  scale = 0.1;
  z = 12.4;
  p = 58;
  flights: Array<{ c: LngLat; zoom: number }> = [];
  private placeCb?: (id: number) => void;
  private mapCb?: (c: LngLat) => void;
  private moveCbs: Array<() => void> = [];

  async init(_el: HTMLElement, _city: City): Promise<void> {}
  setPlaces(p: PlaceSummary[], opts: PlacesOptions = {}): void {
    this.places = p;
    this.dimmed = opts.dimmedIds ?? new Set();
    this.plates = opts.plates ?? [];
  }
  setPerspective(columns: boolean): void { this.p = columns ? 58 : 0; }
  growColumns(): void {
    this.grown = true;
  }
  at: LngLat = { lat: 49.84, lng: 24.03 };
  center(): LngLat { return this.at; }
  async flyTo(c: LngLat, zoom: number): Promise<void> {
    this.flights.push({ c, zoom });
    this.z = zoom;
    this.at = c;
    this.fireMove();
  }
  onPlaceClick(cb: (id: number) => void): void {
    this.placeCb = cb;
  }
  onMapClick(cb: (c: LngLat) => void): void {
    this.mapCb = cb;
  }
  onMove(cb: () => void): () => void {
    this.moveCbs.push(cb);
    return () => (this.moveCbs = this.moveCbs.filter((x) => x !== cb));
  }
  project(c: LngLat) {
    return { x: (c.lng - 24) * 10000, y: (50 - c.lat) * 10000 };
  }
  metersToPixels(m: number): number {
    return m * this.scale;
  }
  zoom(): number {
    return this.z;
  }
  bearing(): number { return 0; }
  pitch(): number {
    return this.p;
  }
  columnHeightPx(): number {
    return 0;
  }
  destroy(): void {}

  // test helpers
  clickPlace(id: number) {
    this.placeCb?.(id);
  }
  clickMap(c: LngLat) {
    this.mapCb?.(c);
  }
  fireMove() {
    this.moveCbs.forEach((cb) => cb());
  }
}
