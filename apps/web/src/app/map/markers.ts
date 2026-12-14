import type { PlaceSummary } from '@kebabarium/shared';

export interface Marker {
  place: PlaceSummary;
  ids: number[];
  x: number;
  y: number;
  named: boolean;
}

export function markerOrder(places: PlaceSummary[], selected: number | null, dimmed: Set<number>): PlaceSummary[] {
  return [...places].sort(
    (a, b) =>
      Number(b.id === selected) - Number(a.id === selected) ||
      Number(dimmed.has(a.id)) - Number(dimmed.has(b.id)) ||
      (a.rank ?? Infinity) - (b.rank ?? Infinity) ||
      a.id - b.id,
  );
}

/** Anchor groups at their best visible spot. Keep the same anchor while panning.
 * Reserve room for a label only if it won't cover another marker. */
export function layoutMarkers(
  places: PlaceSummary[],
  project: (p: PlaceSummary) => { x: number; y: number },
  width: number,
  height: number,
  street: boolean,
): Marker[] {
  const markers: Marker[] = [];
  const rows: Marker[][] = [];
  for (const place of places) {
    const { x, y } = project(place);
    if (!Number.isFinite(x + y) || x < 0 || x > width || y < 0 || y > height) continue;
    const row = Math.floor(y / 49);
    const hit = rows[row]?.find((m) => Math.abs(m.x - x) < 66 && Math.abs(m.y - y) < 49);
    if (hit) hit.ids.push(place.id);
    else {
      const m = { place, ids: [place.id], x, y, named: false };
      markers.push(m);
      for (let i = Math.max(0, row - 1); i <= row + 1; i++) (rows[i] ??= []).push(m);
    }
  }
  for (const m of markers) {
    if (m.ids.length > 1 || (!street && (m.place.rank ?? Infinity) > 3)) continue;
    m.named =
      m.x >= 92 &&
      m.x <= width - 92 &&
      !rows[Math.floor(m.y / 49)]!.some(
        (other) => other !== m && Math.abs(other.y - m.y) < 49 && Math.abs(other.x - m.x) < (other.named ? 188 : 126),
      );
  }
  return markers;
}
