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

  // Toasted flatbread, printed paper kimono, obi and rolled rim.
  band(0, 0.29, 0.09, 0.34, 0xdf9948);
  band(0.09, 0.34, 0.96, 0.43, 0xffd28b, 1);
  // Plump cheeks taper back into the toasted rim.
  band(0.96, 0.43, 1.15, 0.57, 0xffdfa6, 1);
  band(1.15, 0.57, 1.42, 0.595, 0xffdfa6, 1);
  band(1.42, 0.595, 1.68, 0.56, 0xffdfa6, 1);
  band(1.68, 0.56, 1.84, 0.49, 0xffd28b, 1);
  band(0.05, 0.35, 0.95, 0.46, 0xffffff, 2);
  band(0.24, 0.389, 0.45, 0.415, 0xffffff, 3);
  band(0.95, 0.46, 1.01, 0.47, 0xfff1d2);
  band(1.01, 0.47, 1.03, 0.43, 0xffb450);
  band(1.65, 0.575, 1.94, 0.523, 0xffdf99, 0, 0.16);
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
  // Camera-facing folded ears and mitten paws. Parts 7–9 stay with the face
  // while the fillings rotate with the map.
  for (const side of [-1, 1]) {
    // The zombie shuffle lifts one slipper while the other stays planted.
    chunk(.235*side,-.19,.105,.195*side,.24,.105,0x9ec884,14);
    // Parametric sleeve vertices: side, angle around the arm, cuff weight.
    for (let i=0; i<6; i++) {
      const a = tau*i/6, b = tau*(i+1)/6;
      triangle([side,a,0],[side,b,0],[side,a,1],0xffffff,15);
      triangle([side,a,1],[side,b,0],[side,b,1],0xffffff,15);
    }
    const point = (x: number, y: number, z: number): Point => [side*x, y, z];
    const ear = [
      point(.26,-.37,1.79), point(.60,-.30,2.28), point(.69,-.26,2.31),
      point(.73,-.22,2.24), point(.68,-.21,1.78), point(.50,-.31,1.63),
    ];
    const front = point(.53,-.46,1.93);
    const back = point(.46,.015,1.89);
    for (let i=0; i<ear.length; i++) {
      const a = ear[i]!, b = ear[(i+1)%ear.length]!;
      triangle(a,b,front,0xffdc9a,7);
      triangle(b,a,back,0xd77b43,7);
    }
    triangle(point(.40,-.47,1.84),point(.64,-.38,2.20),point(.605,-.45,1.79),0xff8294,8);

    const paw = (angle: number, latitude: number): Point => point(
      .37 + .126*Math.cos(angle)*Math.cos(latitude),
      -.49 + .128*Math.sin(angle)*Math.cos(latitude),
      .971 + .147*Math.sin(latitude),
    );
    for (let i=0; i<8; i++) {
      const a = tau*i/8, b = tau*(i+1)/8;
      for (let j=-2; j<2; j++) {
        const lo = j*tau/8, hi = (j+1)*tau/8;
        if (j !== -2) triangle(paw(a,lo),paw(b,lo),paw(a,hi),0xffefd3,9);
        if (j !== 1) triangle(paw(b,lo),paw(b,hi),paw(a,hi),0xffefd3,9);
      }
    }
  }
  // Headband and two free ends. Their first edge stays fixed at the knot.
  band(1.65, .677, 1.93, .652, 0xffffff, 11);
  for (const tail of [12, 13]) {
    const edge = (i: number, side: number): Point => {
      const t = i / 6;
      const high = tail === 12;
      return [
        -.59 - t*(high ? .61 : .48) + side*t*.043,
        .08 + t*.11,
        1.77 + t*(high ? .14 : -.31) + side*(.077-.023*t),
      ];
    };
    for (let i=0; i<6; i++) {
      const a = edge(i,-1), b = edge(i,1), c = edge(i+1,1), d = edge(i+1,-1);
      triangle(a,b,c,0xffffff,tail);
      triangle(a,c,d,0xffffff,tail);
    }
  }
  // Small heart beside the waving paw. Local x/z are screen coordinates.
  const heart: Point[] = [
    [0,0,.11], [.07,0,.17], [.16,0,.16], [.205,0,.09], [.19,0,.01], [0,0,-.18],
    [-.19,0,.01], [-.205,0,.09], [-.16,0,.16], [-.07,0,.17],
  ];
  heart.forEach((p,i) => triangle([0,0,0],p,heart[(i+1)%heart.length]!,0xff467a,10));
  // Screen-aligned frame for the selected ninja's manga speed lines.
  triangle([-1,-1,0],[1,-1,0],[1,1,0],0xffffff,16);
  triangle([1,1,0],[-1,1,0],[-1,-1,0],0xffffff,16);
  // A separate screen-space quad for the summoning seal above the paw.
  triangle([-1,-1,0],[1,-1,0],[1,1,0],0xffffff,19);
  triangle([-1,-1,0],[1,1,0],[-1,1,0],0xffffff,19);
  // A tiny shawarma and its orbiting sparks, only drawn during the summon.
  band(0,.11,.29,.16,0xff7622,17);
  band(.29,.16,.64,.19,0xffdf94,17);
  for (let i=0; i<6; i++) {
    const a = i*tau/6;
    chunk(.105*Math.cos(a),.105*Math.sin(a),.66,.11,.105,.12,
      [0x99dd3e,0xff4635,0xc67128][i%3]!,17);
  }
  for (let i=0; i<4; i++) {
    const a = i*tau/4;
    chunk(.35*Math.cos(a),.35*Math.sin(a),.12+i*.16,.041,.041,.092,0xffdf57,18);
  }
  // Fly bodies and pale wings have their own orbit indices.
  for (const part of [5, 6]) {
    chunk(0, 0, 0, 0.088, 0.077, 0.082, 0x171418, part);
    for (const side of [-1, 1]) chunk(0.085 * side, 0, 0.07, 0.08, 0.042, 0.045, 0xd4ebed, part);
  }
  return new Float32Array(data);
}
