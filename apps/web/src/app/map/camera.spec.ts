import { describe, expect, it } from 'vitest';
import { centerFor, fitView, offsetOf } from './camera';

const lviv = { lat: 49.84, lng: 24.03 };
const flat = { bearing: 0, pitch: 0, height: 900 };
const tilted = { bearing: -18, pitch: 58, height: 900 };

describe('camera', () => {
  it('draws a point exactly where it was asked to be', () => {
    for (const pose of [flat, tilted]) for (const [x, y] of [[0, 0], [200, 0], [-80, -240], [50, 180]] as const) {
      const at = offsetOf(lviv, centerFor(lviv, 15, x, y, pose), 15, pose);
      expect(at.x).toBeCloseTo(x, 3);
      expect(at.y).toBeCloseTo(y, 3);
    }
  });
  it('fits all points into the free part of the screen', () => {
    const points = [{ lat: 49.80, lng: 23.95 }, { lat: 49.88, lng: 24.10 }, { lat: 49.79, lng: 24.06 }];
    const inset = { top: 170, right: 110, bottom: 130, left: 460 };
    for (const pose of [flat, tilted]) {
      const { center, zoom } = fitView(points, 1440, inset, pose, 8, 16);
      for (const p of points) {
        const at = offsetOf(p, center, zoom, pose);
        expect(720 + at.x).toBeGreaterThan(450);
        expect(720 + at.x).toBeLessThan(1340);
        expect(450 + at.y).toBeGreaterThan(160);
        expect(450 + at.y).toBeLessThan(780);
      }
    }
  });
  it('does not dive to street level for a single point', () => {
    expect(fitView([lviv], 390, { top: 0, right: 0, bottom: 0, left: 0 }, flat, 10, 15.5).zoom).toBe(15.5);
  });
});
