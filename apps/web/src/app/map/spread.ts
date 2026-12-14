import type { PlaceSummary } from '@kebabarium/shared';
import type { LngLat } from './map-provider';

/** Places closer than this to a group's first member share one spot (food courts, one address). */
export const JOIN_M = 45;
/** Distance between neighbouring columns once spread: column diameter (2 × 38 m) plus a gap. */
export const SPACING_M = 85;
/** A single ring holds up to this many columns; bigger groups go to a centre column plus hex rings. */
const MAX_RING = 10;
const M_PER_DEG_LAT = 111320;

export interface PlaceGroup {
  /** Where the places really are (average of their coordinates). */
  center: LngLat;
  /** Members, best score first; the drawing order around the ring. */
  ids: number[];
  /** Radius of the outermost ring the columns stand on. */
  ringM: number;
  /** Radius of the ground plate drawn under the group. */
  plateM: number;
}

export interface Spread {
  /** Places in the input order; grouped ones are copies with the position they are drawn at. */
  shown: PlaceSummary[];
  groups: PlaceGroup[];
  groupOf: Map<number, PlaceGroup>;
}

export function distanceM(a: LngLat, b: LngLat): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

function offset(c: LngLat, northM: number, eastM: number): LngLat {
  return { lat: c.lat + northM / M_PER_DEG_LAT, lng: c.lng + eastM / (M_PER_DEG_LAT * Math.cos((c.lat * Math.PI) / 180)) };
}

/** Offsets (metres north, east) for n columns at least SPACING_M apart. */
function slots(n: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const ring = (count: number, r: number, turn = 0) => {
    for (let k = 0; k < count; k++) {
      const a = turn + (2 * Math.PI * k) / count;
      out.push([r * Math.cos(a), r * Math.sin(a)]);
    }
  };
  if (n <= MAX_RING) {
    ring(n, Math.max(SPACING_M / 2, SPACING_M / (2 * Math.sin(Math.PI / n))));
    return out;
  }
  // centre + rings of 6k at k × spacing (neighbours on ring k are ≥ 1.04 × spacing apart)
  out.push([0, 0]);
  for (let k = 1, left = n - 1; left > 0; k++) {
    const count = Math.min(6 * k, left);
    ring(count, k * SPACING_M, k % 2 ? 0 : Math.PI / (6 * k));
    left -= count;
  }
  return out;
}

const byScore = (a: PlaceSummary, b: PlaceSummary) =>
  Number(a.status === 'dead') - Number(b.status === 'dead') || (b.score ?? -1) - (a.score ?? -1) || a.id - b.id;

/**
 * Groups places that would stand inside each other's column and spreads each group on a ring
 * around the real spot, so every place stays visible and clickable.
 */
export function spreadPlaces(places: PlaceSummary[]): Spread {
  const taken = new Set<number>();
  const pos = new Map<number, LngLat>();
  const groups: PlaceGroup[] = [];
  const groupOf = new Map<number, PlaceGroup>();

  for (const seed of places) {
    if (taken.has(seed.id)) continue;
    const members = places.filter((p) => !taken.has(p.id) && distanceM(seed, p) <= JOIN_M);
    members.forEach((p) => taken.add(p.id));
    if (members.length < 2) continue;
    members.sort(byScore);
    const center = {
      lat: members.reduce((s, p) => s + p.lat, 0) / members.length,
      lng: members.reduce((s, p) => s + p.lng, 0) / members.length,
    };
    const at = slots(members.length);
    const ringM = Math.max(...at.map(([n, e]) => Math.hypot(n, e)));
    const group: PlaceGroup = { center, ids: members.map((p) => p.id), ringM, plateM: ringM + 52 };
    members.forEach((p, i) => {
      pos.set(p.id, offset(center, at[i]![0], at[i]![1]));
      groupOf.set(p.id, group);
    });
    groups.push(group);
  }

  const shown = places.map((p) => {
    const q = pos.get(p.id);
    return q ? { ...p, lat: q.lat, lng: q.lng } : p;
  });
  return { shown, groups, groupOf };
}
