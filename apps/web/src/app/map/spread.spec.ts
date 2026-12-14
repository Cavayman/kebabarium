import type { PlaceSummary } from '@kebabarium/shared';
import { distanceM, spreadPlaces, SPACING_M } from './spread';

const place = (id: number, lat: number, lng: number, score: number | null = 4): PlaceSummary => ({
  id, name: `P${id}`, lat, lng, district: null, address: null, status: 'open', deadReason: null, movedToPlaceId: null,
  chainId: null, chainName: null, logoUrl: null, score, ourScore: null, ourCount: 0, googleRating: null, googleRatingCount: null,
  googleAttribution: false, reviewCount: 0,
});

describe('spreadPlaces', () => {
  it('leaves a lone place where it is', () => {
    const a = place(1, 49.84, 24.02);
    const b = place(2, 49.85, 24.03); // ~1.3 km away
    const s = spreadPlaces([a, b]);
    expect(s.shown).toEqual([a, b]);
    expect(s.groups).toEqual([]);
    expect(s.groupOf.size).toBe(0);
  });

  it('puts places at the same address on a ring around their spot so every column is visible', () => {
    const at = [49.8700721, 24.0231411] as const;
    const ps = [place(184, ...at, 4.3), place(186, ...at, 3.9), place(7, at[0] + 0.00003, at[1], 4.6)];
    const s = spreadPlaces(ps);
    expect(s.groups).toHaveLength(1);
    const g = s.groups[0]!;
    expect(g.ids).toEqual([7, 184, 186]); // best score first
    expect(s.groupOf.get(186)).toBe(g);
    for (let i = 0; i < s.shown.length; i++) {
      for (let j = i + 1; j < s.shown.length; j++) expect(distanceM(s.shown[i]!, s.shown[j]!)).toBeGreaterThan(SPACING_M * 0.95);
      expect(distanceM(s.shown[i]!, g.center)).toBeCloseTo(g.ringM, 0);
    }
    expect(g.plateM).toBeGreaterThan(g.ringM);
    // only the drawn position moves; ids, names and order stay
    expect(s.shown.map((p) => [p.id, p.name])).toEqual(ps.map((p) => [p.id, p.name]));
    expect(ps[1]!.lat).toBe(at[0]);
  });

  it('keeps big food courts compact and still apart', () => {
    const ps = Array.from({ length: 14 }, (_, i) => place(i + 1, 49.84 + i * 0.000005, 24.02));
    const s = spreadPlaces(ps);
    expect(s.groups).toHaveLength(1);
    for (let i = 0; i < s.shown.length; i++)
      for (let j = i + 1; j < s.shown.length; j++) expect(distanceM(s.shown[i]!, s.shown[j]!)).toBeGreaterThan(SPACING_M * 0.95);
    expect(Math.max(...s.shown.map((p) => distanceM(p, s.groups[0]!.center)))).toBeLessThan(SPACING_M * 2.2);
  });

  it('does not chain neighbours into one endless group', () => {
    // a row of places 30 m apart: groups stay within the join distance of their first member
    const ps = Array.from({ length: 6 }, (_, i) => place(i + 1, 49.84 + (i * 30) / 111320, 24.02));
    const s = spreadPlaces(ps);
    expect(s.groups.length).toBeGreaterThan(1);
    for (const g of s.groups) expect(g.ids.length).toBeLessThanOrEqual(3);
  });
});
