import type { PlaceSummary } from '@kebabarium/shared';
import type { MapProvider } from './map-provider';
import { wrapMesh } from './wrap-mesh';

const vertex = `#version 300 es
layout(location=0) in vec3 pos;
layout(location=1) in vec3 tint;
layout(location=2) in float part;
layout(location=3) in vec4 anchor; // x, y, width, height multiplier
layout(location=4) in vec4 style; // rating, rotation, brightness, phase
uniform vec2 size;
uniform float pitch, time, growth;
uniform int reacting;
uniform float bounce;
out vec3 rgb;
out vec3 local;
out vec2 facing;
flat out vec4 expression; // face visibility, blink, wink, brightness
flat out float material;
flat out float rating;
void main() {
  rating = style.x;
  material = part;
  local = pos;
  vec3 p = pos;
  rgb = tint;
  if (part >= 5.) {
    if (rating < 0. || rating >= 3.) { gl_Position = vec4(2.,2.,0.,1.); return; }
    float a = time * (part == 5. ? 4. : -3.) + style.w + part;
    p += vec3(.66*cos(a), .49*sin(a), 2.85+.26*sin(2.*a));
  } else {
    if (rating < 3.) rgb = mix(rgb,vec3(dot(rgb, vec3(.3,.6,.1))),rating < 0. ? .93 : .62);
    if (rating >= 0. && rating < 3.) {
      rgb *= vec3(.76,.82,.54);
      p.x += .25*p.z*p.z/4.;
    }
    if (part == 4. && rating >= 0. && rating < 4.) p.z = 1.92 + .55*(p.z-1.92);
    if (part == 2. && rating >= 4.6) rgb = tint * vec3(1.15,1.52,1.15);
  }
  float c = cos(style.y), s = sin(style.y);
  p.xy = mat2(c,s,-s,c) * p.xy;
  facing = p.xy;
  float pulse = gl_InstanceID == reacting ? bounce : 0.;
  float visible = rating == -2. ? 0. : smoothstep(11.,18.,anchor.z);
  float blink = 0., lean = 0., breath = 0.;
  if (visible > 0. && time > 0. && style.z > .5) {
    float phase = mod(time + style.w, 5.4);
    blink = 1. - smoothstep(.04,.18,abs(phase - .5));
    float beat = sin(phase * 2.3271);
    breath = .018 * beat * visible;
    lean = .05 * visible * (1. - smoothstep(.0,.8,abs(phase-.6)));
    if (sin(style.w) < 0.) lean *= -1.;
  }
  expression = vec4(visible,blink,smoothstep(.08,.55,pulse),style.z);
  // Bend around the base so the pin stays on its geographic position.
  p.x += (lean + .085*pulse)*p.z;
  p.z *= anchor.w * growth * (1. + pulse*.13 + breath);
  p.xy *= 1. - .08*pulse;
  rgb *= 1. + .2*pulse;
  vec2 xy = anchor.xy + anchor.z*vec2(p.x, -p.z*sin(pitch) - p.y*cos(pitch));
  float depth = anchor.y + anchor.z * (p.z*cos(pitch)-p.y*sin(pitch));
  gl_Position = vec4(xy/size*vec2(2.,-2.)+vec2(-1.,1.), .5-depth/size.y*.65, 1.);
  rgb *= style.z;
}`;

const fragment = `#version 300 es
precision highp float;
in vec3 rgb;
in vec3 local;
in vec2 facing;
flat in vec4 expression;
flat in float material;
flat in float rating;
out vec4 color;
void main() {
  vec3 col = rgb;
  if (material == 1.) {
    float u = atan(local.y,local.x);
    float grill = abs(fract(local.z*4. + .86*sin(u))-.5);
    col *= mix(.54,1.,smoothstep(.02,.15,grill));
    // Draw on the front of the flatbread, independent of the camera bearing.
    if (expression.x > 0. && facing.y < 0.) {
      vec2 f = vec2(facing.x, local.z - 1.38);
      float aa = clamp(fwidth(f.x)*.65,.01,.055);
      float mask = expression.x * (1. - smoothstep(.17,.29,abs(f.y)));
      vec3 skin = mix(col, rgb, .9);
      vec3 ink = vec3(.14,.055,.045)*expression.w;
      bool sad = rating >= 0. && rating < 3.;
      vec2 cheek = vec2(abs(f.x)-.30,(f.y+.052)*1.6);
      skin = mix(skin, vec3(1.,.27,.24)*expression.w, .76*(1.-smoothstep(.04,.11,length(cheek))));
      float shut = max(expression.y, f.x > 0. ? expression.z : 0.);
      vec2 eye = vec2(abs(f.x)-.194,f.y-.054);
      float openEye = length(eye*vec2(1.,.79))-.077;
      float lid = length(vec2(eye.x,eye.y-.025+abs(eye.x)*.53)*vec2(.48,1.))-.036;
      skin = mix(skin,ink,1.-smoothstep(-aa,aa,mix(openEye,lid,shut)));
      float shine = length(eye-vec2(-.018,.032));
      skin = mix(skin,vec3(expression.w),(1.-shut)*(1.-smoothstep(.009,.027+aa*.4,shine)));
      float curve = (sad ? -1. : 1.) * (5.*f.x*f.x-.021);
      float smile = max(abs(f.y+.092-curve)-.026,abs(f.x)-.092);
      skin = mix(skin,ink,1.-smoothstep(-aa,aa,smile));
      col = mix(col,skin,mask);
    }
  }
  if (material == 3.) {
    float ix = floor(atan(local.y,local.x)*3.1831);
    if (mod(ix+step(.225,local.z),2.) == 0.) col *= vec3(.46,.19,.09);
  }
  color = vec4(col,1.);
}`;

export function wrapScale(p: PlaceSummary): number {
  if (p.status === 'dead') return 0.38;
  if (p.score == null) return 0.72;
  return 0.7 + Math.max(0, p.score - 3) * 0.33;
}

interface Hit {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One static mesh and one streamed buffer for every visible place.
 * Independent of the tile engine. Only camera changes reproject the pins. */
export class WrapLayer {
  private readonly program: WebGLProgram;
  private readonly mesh: WebGLBuffer;
  private readonly instances: WebGLBuffer;
  private readonly vertices: number;
  private data = new Float32Array(0);
  private hits: Hit[] = [];
  private heights = new Map<number, number>();
  private frame = 0;
  private timer = 0;
  private start = -Infinity;
  private reaction = -Infinity;
  private activeId = -1;
  private flies = false;
  private awake = false;
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly clock: WebGLUniformLocation | null;
  private readonly growth: WebGLUniformLocation | null;
  private readonly reacting: WebGLUniformLocation | null;
  private readonly bounce: WebGLUniformLocation | null;
  private readonly size: WebGLUniformLocation | null;
  private readonly pitch: WebGLUniformLocation | null;

  constructor(
    private canvas: HTMLCanvasElement,
    private gl: WebGL2RenderingContext,
  ) {
    this.program = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader) ?? 'shader');
      gl.attachShader(this.program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(this.program);
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(this.program) ?? 'link');
    gl.useProgram(this.program);
    this.clock = gl.getUniformLocation(this.program, 'time');
    this.growth = gl.getUniformLocation(this.program, 'growth');
    this.reacting = gl.getUniformLocation(this.program, 'reacting');
    this.bounce = gl.getUniformLocation(this.program, 'bounce');
    this.size = gl.getUniformLocation(this.program, 'size');
    this.pitch = gl.getUniformLocation(this.program, 'pitch');
    gl.enable(gl.DEPTH_TEST);
    const attr = (index: number, count: number, stride: number, offset: number, divisor = 0) => {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, count, gl.FLOAT, false, stride * 4, offset * 4);
      gl.vertexAttribDivisor(index, divisor);
    };
    this.mesh = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.mesh);
    const mesh = wrapMesh();
    this.vertices = mesh.length / 7;
    gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
    attr(0, 3, 7, 0);
    attr(1, 3, 7, 3);
    attr(2, 1, 7, 6);
    this.instances = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    attr(3, 4, 8, 0, 1);
    attr(4, 4, 8, 4, 1);
  }

  update(map: MapProvider, places: PlaceSummary[], zoom: number, dimmed: Set<number>, selected: number | null): void {
    const { canvas, gl } = this;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio, 1.75);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    const pitch = (Math.max(32, map.pitch()) * Math.PI) / 180;
    gl.uniform2f(this.size, w, h);
    gl.uniform1f(this.pitch, pitch);
    const bearing = (map.bearing() * Math.PI) / 180;
    const base = Math.min(48, Math.max(9, (places.length > 100 ? 15 : 23) * 2 ** ((zoom - 12.4) * 0.43)));
    this.hits.length = 0;
    this.heights.clear();
    this.flies = false;
    this.awake = false;
    if (this.data.length < places.length * 8) this.data = new Float32Array(places.length * 8);
    for (const p of places) {
      const { x, y } = map.project(p);
      if (x < -60 || x > w + 60 || y < -30 || y > h + 210) continue;
      const width = base * (0.78 + (0.42 * y) / h) * (p.id === selected ? 1.18 : 1);
      const scale = wrapScale(p);
      const height = width * (2.25 * scale * Math.sin(pitch) + 0.26 * Math.cos(pitch));
      const rating = p.status === 'dead' ? -2 : (p.score ?? -1);
      if (rating >= 0 && rating < 3) this.flies = true;
      const light = dimmed.has(p.id) ? 0.32 : p.status === 'dead' ? 0.52 : p.id === selected ? 1.25 : 1;
      if (width > 11 && light >= 1 && rating !== -2) this.awake = true;
      const angle = p.id * 2.4;
      const offset = this.hits.length * 8;
      this.data[offset] = x;
      this.data[offset + 1] = y;
      this.data[offset + 2] = width;
      this.data[offset + 3] = scale;
      this.data[offset + 4] = rating;
      this.data[offset + 5] = angle + bearing;
      this.data[offset + 6] = light;
      this.data[offset + 7] = angle;
      this.hits.push({ id: p.id, x, y, w: width, h: height });
      this.heights.set(p.id, height);
    }
    gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.DYNAMIC_DRAW);
    this.paint();
  }

  /** Prefer full names, falling back to the score when the label would hide another wrap. */
  labelSpace(id: number, x: number, y: number, width: number): boolean {
    if (x < width / 2 || x > this.canvas.clientWidth - width / 2 || y < 32 || y > this.canvas.clientHeight) return false;
    return !this.hits.some(h => h.id !== id && Math.abs(h.x - x) < (width + h.w) / 2 &&
      h.y > y - 30 && h.y - h.h < y - 4);
  }

  height(id: number): number {
    return this.heights.get(id) ?? 0;
  }

  pick(x: number, y: number): number | undefined {
    let best = Infinity,
      id: number | undefined;
    for (const hit of this.hits) {
      const dx = Math.abs(x - hit.x),
        dy = hit.y - y;
      if (dx > Math.max(12, hit.w * 0.64) || dy < -6 || dy > hit.h + 6) continue;
      const distance = dx + 0.4 * Math.abs(dy - hit.h * 0.5);
      if (distance < best) {
        best = distance;
        id = hit.id;
      }
    }
    return id;
  }

  react(id: number): void {
    if (!this.heights.has(id) || this.reduced.matches) return;
    this.activeId = id;
    this.reaction = performance.now();
    this.paint();
  }

  grow(): void {
    this.start = performance.now();
    this.paint();
  }

  private paint = (): void => {
    const { gl } = this;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    const now = performance.now();
    const t = this.reduced.matches ? 1 : Math.min(1, (now - this.reaction) / 850);
    gl.uniform1i(this.reacting, t < 1 ? this.hits.findIndex((h) => h.id === this.activeId) : -1);
    gl.uniform1f(this.bounce, Math.sin(t * 3 * Math.PI) * (1 - t));
    const k = this.reduced.matches ? 1 : Math.min(1, (now - this.start) / 540);
    gl.uniform1f(this.clock, this.reduced.matches ? 0 : now / 1000);
    gl.uniform1f(this.growth, 1 - (1 - k) ** 3);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, this.vertices, this.hits.length);
    if (k < 1 || t < 1) this.frame = requestAnimationFrame(this.paint);
    else if ((this.flies || this.awake) && !this.reduced.matches && !document.hidden)
      this.timer = window.setTimeout(() => {
        this.frame = requestAnimationFrame(this.paint);
      }, this.flies ? 50 : 80);
  };

  clear(): void {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    this.hits.length = 0;
    this.heights.clear();
    this.flies = false;
    this.awake = false;
    this.gl.clear(this.gl.COLOR_BUFFER_BIT | this.gl.DEPTH_BUFFER_BIT);
  }

  destroy(): void {
    this.clear();
    this.gl.deleteBuffer(this.mesh);
    this.gl.deleteBuffer(this.instances);
    this.gl.deleteProgram(this.program);
  }
}
