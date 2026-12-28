import type { LngLat } from './map-provider';

/** `height` of the screen gives the perspective: both engines look from one and a half screens away. */
export interface Pose { bearing: number; pitch: number; height: number }
/** Screen edges covered by cards and bars. */
export interface Insets { top: number; right: number; bottom: number; left: number }
interface Point { x: number; y: number }

const DISTANCE = 1.5;
const world = (zoom: number) => 512 * 2 ** zoom;
const mercator = (c: LngLat): Point => ({ x: c.lng / 360, y: -Math.asinh(Math.tan((c.lat * Math.PI) / 180)) / (2 * Math.PI) });
const lngLat = (p: Point): LngLat => ({ lng: p.x * 360, lat: (Math.atan(Math.sinh(-p.y * 2 * Math.PI)) * 180) / Math.PI });
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Pixels from the middle of the screen to where `c` is drawn. */
export function offsetOf(c: LngLat, center: LngLat, zoom: number, pose: Pose): Point {
  const a = rad(pose.bearing), p = rad(pose.pitch), far = pose.height * DISTANCE;
  const from = mercator(center), to = mercator(c);
  const dx = (to.x - from.x) * world(zoom), dy = (to.y - from.y) * world(zoom);
  const right = dx * Math.cos(a) + dy * Math.sin(a), up = dx * Math.sin(a) - dy * Math.cos(a);
  const scale = far / Math.max(far * .1, far + up * Math.sin(p));
  return { x: right * scale, y: -up * Math.cos(p) * scale };
}

/** The camera centre that draws `c` that many pixels right of and below the middle of the screen. */
export function centerFor(c: LngLat, zoom: number, dx: number, dy: number, pose: Pose): LngLat {
  const a = rad(pose.bearing), p = rad(pose.pitch), far = pose.height * DISTANCE;
  const up = (-dy * far) / Math.max(far * .1, far * Math.cos(p) + dy * Math.sin(p));
  const right = (dx * (far + up * Math.sin(p))) / far;
  const at = mercator(c);
  return lngLat({
    x: at.x - (right * Math.cos(a) + up * Math.sin(a)) / world(zoom),
    y: at.y - (right * Math.sin(a) - up * Math.cos(a)) / world(zoom),
  });
}

/** The closest camera that keeps every point inside the free part of the screen. */
export function fitView(points: LngLat[], width: number, inset: Insets, pose: Pose, min: number, max: number): { center: LngLat; zoom: number } {
  const w = Math.max(80, width - inset.left - inset.right), h = Math.max(60, pose.height - inset.top - inset.bottom);
  const aim = { x: (inset.left - inset.right) / 2, y: (inset.top - inset.bottom) / 2 };
  const mean = (get: (c: LngLat) => number) => (Math.min(...points.map(get)) + Math.max(...points.map(get))) / 2;
  let center = { lat: mean(c => c.lat), lng: mean(c => c.lng) }, zoom = min;
  // Perspective stretches the near side, so approach the answer in a few steps.
  for (let i = 0; i < 12; i++) {
    const seen = points.map(c => offsetOf(c, center, zoom, pose));
    const xs = seen.map(p => p.x), ys = seen.map(p => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const middle = centerFor(center, zoom, -(x0 + x1) / 2, -(y0 + y1) / 2, pose);
    zoom = Math.max(min, Math.min(max, zoom + Math.log2(Math.min(w / Math.max(x1 - x0, 1), h / Math.max(y1 - y0, 1)))));
    center = centerFor(middle, zoom, aim.x, aim.y, pose);
  }
  return { center, zoom };
}
