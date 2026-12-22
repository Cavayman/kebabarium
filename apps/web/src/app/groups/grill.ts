import { profiles, type Graphics } from '../ninja/graphics';
import type { spitScene } from './spit-effects';
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// One draw call for the grilled layers. A small, reusable pool for falling slices.
export function roast(canvas: HTMLCanvasElement, graphics: Graphics, portion = 0) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  let quality = graphics.quality();
  renderer.setPixelRatio(Math.min(devicePixelRatio, profiles[quality].ratio));
  renderer.setSize(300, 320, false);
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-2.6, 2.6, 2.77, -2.77, 0.1, 50);
  camera.position.set(0, 1.55, 9);
  camera.lookAt(0, 0, 0);
  const light = new T.DirectionalLight(0xffe5bc, 2.7);
  light.position.set(-4, 5, 4);
  const rim = new T.DirectionalLight(0xff642b, 3.5);
  rim.position.set(2, 1, -2);
  scene.add(light, rim, new T.HemisphereLight(0xffefd8, 0xaa4730, 1.65));
  const meat = new T.Group();
  scene.add(meat);
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.68 });
  const metal = new T.MeshStandardMaterial({ color: 0xe9e6ea, metalness: 0.45, roughness: 0.27 });
  const layers: T.BufferGeometry[] = [];
  let seed = 12;
  const rand = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
  const col = new T.Color();
  for (let i = 0; i < 42; i++) {
    const y = -1.52 + i * 0.083,
      r = 0.68 + 0.012 * i + 0.08 * Math.sin(i * 0.28) + rand() * 0.055;
    const layer = new T.CylinderGeometry(r + 0.02, r, 0.12, 32, 1, false).toNonIndexed();
    const a = layer.getAttribute('position');
    const colors = [];
    const shade = [0xaf4720, 0xc65822, 0xed9547, 0xa33b1e, 0xde7330][i % 5]!;
    for (let k = 0; k < a.count; k++) {
      const x = a.getX(k),
        z = a.getZ(k),
        angle = Math.atan2(x, z);
      const d = 1 + 0.05 * Math.sin(angle * 6 + i * 0.7) + 0.04 * Math.cos(angle * 9 + i * 0.16);
      a.setXYZ(k, x * d, a.getY(k) + 0.042 * Math.sin(angle * 4 + i * 0.16), z * d);
      col.setHex(shade).multiplyScalar((0.63 + rand() * 0.7) * (Math.sin(angle * 8 + i * 0.12) > 0.82 ? 0.31 : 1));
      colors.push(col.r, col.g, col.b);
    }
    layer.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    layer.computeVertexNormals();
    layer.translate(0, y, 0);
    layers.push(layer);
  }
  meat.add(new T.Mesh(mergeGeometries(layers), mat));
  layers.forEach((l) => l.dispose());
  // A single glossy ribbon follows the changing radius of the spinning kebab.
  const path = Array.from({length:161},(_,i)=>{
    const t=i/160, a=t*Math.PI*6;
    const y=1.86-2.35*t-.15*Math.sin(6*a)-.24*Math.pow(Math.max(0,Math.cos(5*a)),8);
    const layer=(y+1.52)/.083;
    const radius=(.75+.012*layer+.08*Math.sin(layer*.28))*
      (1+.05*Math.sin(a*6+layer*.7)+.04*Math.cos(a*9+layer*.16));
    return new T.Vector3(radius*Math.sin(a),y,radius*Math.cos(a));
  });
  const dressing = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(path),160,.046,6,false),
    new T.MeshStandardMaterial({color:0xffe7ae,roughness:.28}));
  dressing.visible=false;
  meat.add(dressing);
  const coals = new T.PointLight(0xff5b12,3,5);
  coals.position.set(0,-1.65,1.42);
  scene.add(coals);
  const shape = (g: T.BufferGeometry, y: number, m: T.Material = metal) => {
    const mesh = new T.Mesh(g, m);
    mesh.position.y = y;
    scene.add(mesh);
    return mesh;
  };
  shape(new T.CylinderGeometry(0.067, 0.067, 4.8, 12), 0.12);
  shape(new T.CylinderGeometry(0.38, 0.42, 0.12, 32), 2.04);
  shape(new T.CylinderGeometry(0.77, 0.65, 0.12, 32), -1.64);
  shape(new T.CylinderGeometry(1.85, 1.65, 0.14, 48), -2.22);
  shape(new T.CylinderGeometry(1.66, 1.7, 0.05, 48), -2.12, new T.MeshStandardMaterial({ color: 0xffcf83 }));
  // Share a single mesh for each ornament, even with all the gems unlocked.
  const enamel = new T.MeshStandardMaterial({ metalness: .25, roughness: .2 });
  const bands = shape(mergeGeometries([1.79, 1.63].map((radius, i) =>
    new T.TorusGeometry(radius, .034, 6, 64).rotateX(Math.PI / 2).translate(0, i * .14, 0)
  )), -2.19, enamel);
  const facets = (count: number, radius: number, make: () => T.BufferGeometry) =>
    mergeGeometries(Array.from({ length: count }, (_, i) =>
      make().translate(0, 0, radius).rotateY(i * Math.PI * 2 / count)
    ));
  const jewels = shape(facets(16, 1.74, () => new T.OctahedronGeometry(.105).scale(1, 1.2, 1)), -2.1, enamel);
  const crown = shape(mergeGeometries([
    new T.CylinderGeometry(.49, .42, .16, 16),
    facets(8, .41, () => new T.ConeGeometry(.175, .32, 4).translate(0, .21, 0)),
  ]), 2.1);
  const ruby = shape(new T.OctahedronGeometry(.16), 2.45, enamel);
  bands.visible = jewels.visible = crown.visible = ruby.visible = false;
  const strip = new T.BoxGeometry(0.46, 0.085, 0.21);
  const crispy = new T.MeshStandardMaterial({ color: 0xf39444 });
  const bits = Array.from({ length: 18 }, () => ({ obj: shape(strip, -5, crispy), start: -10000, v: 0 }));
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  let next = 0,
    last = 0,
    frame = 0,
    hit = -500;
  let glow = 0, heat = 1, turn = 0;
  function draw(now: number) {
    frame = requestAnimationFrame(draw);
    if (quality !== graphics.quality()) {
      quality = graphics.quality();
      renderer.setPixelRatio(Math.min(devicePixelRatio, profiles[quality].ratio));
      last = 0;
    }
    if (document.hidden || now - last < 1000 / profiles[quality].fps - 1 || (calm && last && now - hit > 500)) return;
    turn+=Math.min(60,now-last)*(.00087+(heat-1)*.00045);
    last = now;
    meat.rotation.y = calm ? 0 : turn;
    const impact = calm ? 0 : Math.max(0, 1 - (now - hit) / 180);
    meat.scale.x = meat.scale.z = 1 - portion * 0.033 - 0.1 * impact;
    meat.rotation.z = impact * 0.08;
    coals.intensity = 1.2 + heat * .9 + impact * 3 + (calm ? 0 : .42*Math.sin(now*.014));
    rim.intensity = 3.5 + glow * (1 + impact + (calm ? 0 : 0.22*Math.sin(now*0.003)));
    metal.emissiveIntensity = glow * (0.08 + impact * 0.12);
    enamel.emissiveIntensity = .62 + impact * 1.6;
    jewels.rotation.y = -meat.rotation.y * .55;
    crown.rotation.y = ruby.rotation.y = meat.rotation.y;
    for (const b of bits) {
      const t = (now - b.start) / 1000;
      b.obj.visible = t >= 0 && t < 1.8;
      if (!b.obj.visible) continue;
      b.obj.position.set(b.v * (0.55 + Math.min(0.6, t)), Math.max(-2.03, 0.7 + 0.6 * t - 13 * t * t), 1.08);
      b.obj.rotation.set(Math.min(t, 0.5) * 6, b.v * 2, Math.min(t, 0.5) * 12);
    }
    renderer.render(scene, camera);
    graphics.frames.grill++;
  }
  frame = requestAnimationFrame(draw);
  return {
    setActive(active:boolean) {
      cancelAnimationFrame(frame);
      if(active) {
        last=0;
        frame=requestAnimationFrame(draw);
      }
    },
    illuminate(level: number, tint: string, sauce: number, multiplier: number, stage: ReturnType<typeof spitScene>) {
      heat = multiplier;
      dressing.visible=sauce>0;
      dressing.geometry.setDrawRange(0, (45+sauce*23)*36);
      glow = level + stage.tier * .42;
      rim.color.set(level ? tint : stage.light);
      metal.color.set(stage.steel);
      metal.emissive.set(level ? tint : stage.light);
      mat.roughness = .68 - stage.tier * .055;
      enamel.color.set(stage.light);
      enamel.emissive.set(stage.tier === 5 ? '#ff3076' : stage.light);
      bands.visible = stage.tier >= 1;
      jewels.visible = stage.tier >= 2;
      ruby.visible = stage.tier >= 3;
      crown.visible = stage.tier >= 5;
      crown.scale.setScalar(stage.tier === 7 ? 1.16 : 1);
      last = 0;
    },
    cut(progress: number) {
      portion = progress;
      hit = performance.now();
      if (calm) return;
      for (let i = 0; i < 3; i++) {
        const b = bits[next++ % bits.length]!;
        b.start = hit + i * 35;
        b.v = rand() * 2 - 1;
      }
    },
    dispose() {
      cancelAnimationFrame(frame);
      scene.traverse((o) => {
        if (o instanceof T.Mesh) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
      renderer.dispose();
    },
  };
}
