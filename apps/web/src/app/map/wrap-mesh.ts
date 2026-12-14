/** Local coordinates: z up, 1 unit across the open end. Colours are baked
 * per face, so the same low-poly mesh works at both city and street scale. */
type Point = [number, number, number];
const tau = Math.PI * 2;

export function wrapMesh(): Float32Array {
  const data: number[] = [];
  function triangle(a: Point, b: Point, c: Point, rgb: number, part: number) {
    const u = b.map((v, i) => v - a[i]!);
    const v = c.map((n, i) => n - a[i]!);
    const x = u[1]! * v[2]! - u[2]! * v[1]!;
    const y = u[2]! * v[0]! - u[0]! * v[2]!;
    const z = u[0]! * v[1]! - u[1]! * v[0]!;
    const light = 0.79 + (0.32 * (-0.62 * x - 0.42 * y + 0.66 * z)) / (Math.hypot(x, y, z) || 1);
    for (const p of [a, b, c]) data.push(...p, ...[16, 8, 0].map((s) => (((rgb >> s) & 255) * light) / 255), part);
  }

  function band(z: number, r: number, top: number, radius: number, rgb: number, part = 0, slope = 0) {
    const at = (i: number, h: number, size: number): Point => {
      const a = (tau * i) / 18;
      return [size * Math.cos(a), size * Math.sin(a), h + slope * Math.cos(a)];
    };
    for (let i = 0; i < 18; i++) {
      const a = at(i, z, r),
        b = at(i + 1, z, r),
        c = at(i + 1, top, radius),
        d = at(i, top, radius);
      triangle(a, b, c, rgb, part);
      triangle(c, d, a, rgb, part);
    }
  }

  function chunk(x: number, y: number, z: number, w: number, d: number, h: number, rgb: number, part: number) {
    const ring = (i: number): Point => [x + w * Math.cos((i * tau) / 5), y + d * Math.sin((i * tau) / 5), z];
    for (let i = 0; i < 5; i++) {
      triangle(ring(i), ring(i + 1), [x, y, z + h], rgb, part);
      triangle(ring(i + 1), ring(i), [x, y, z - h], rgb, part);
    }
  }

  // Toasted flatbread, folded paper sleeve, checker trim and rolled rim.
  band(0, 0.29, 0.09, 0.34, 0xdf9948);
  band(0.09, 0.34, 1.84, 0.5, 0xffd28b, 1);
  band(0.05, 0.35, 0.94, 0.447, 0xff751c, 2);
  band(0.14, 0.367, 0.31, 0.388, 0xffedcd, 3);
  band(0.94, 0.45, 1.06, 0.46, 0xfff1d2);
  band(1.06, 0.46, 1.08, 0.43, 0xffb450);
  band(1.64, 0.5, 1.94, 0.523, 0xffdf99, 0, 0.16);
  band(1.94, 0.523, 1.96, 0.417, 0xffefc2, 0, 0.16);
  band(1.96, 0.417, 1.89, 0, 0x803a1c, 0, 0.16);
  for (let i = 0; i < 13; i++) {
    const a = (i * tau) / 13;
    chunk(
      0.405 * Math.cos(a),
      0.405 * Math.sin(a),
      1.99 + 0.15 * Math.cos(a),
      0.154,
      0.14,
      0.1 + 0.07 * (i % 3),
      i % 2 ? 0x72b343 : 0xb1e45b,
      4,
    );
  }
  const filling = [0x9f441d, 0xff4634, 0xffc278, 0x9c4025, 0xc778bd, 0xfff0cd, 0xf33926];
  for (let i = 0; i < 17; i++) {
    const a = i * 2.4,
      r = 0.082 * Math.sqrt(i);
    chunk(
      r * Math.cos(a),
      r * Math.sin(a),
      2.19 - r * 0.3 + 0.32 * r * Math.cos(a),
      0.18,
      0.124,
      0.12 + (i % 4) * 0.045,
      filling[i % 7]!,
      4,
    );
  }
  // Fly bodies and pale wings have their own orbit indices.
  for (const part of [5, 6]) {
    chunk(0, 0, 0, 0.088, 0.077, 0.082, 0x171418, part);
    for (const side of [-1, 1]) chunk(0.085 * side, 0, 0.07, 0.08, 0.042, 0.045, 0xd4ebed, part);
  }
  return new Float32Array(data);
}
