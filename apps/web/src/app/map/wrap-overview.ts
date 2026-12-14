// One row per rating state, four outfits plus Appa. Rendered once on the
// GPU from the same mesh, with no readback or external sprite assets.
export const tileWidth = 112;
export const tileHeight = 160;
export const atlasWidth = tileWidth * 5;
export const atlasHeight = tileHeight * 4;
export const atlasPitch = 1;
export const atlasUnit = 40;
export const atlasBottom = 16;
export const atlasLeader = 4;

export function atlasInstances(): Float32Array {
  const data: number[] = [];
  for (const [row, score] of [4.5, 2, -1, -2].entries()) {
    for (let col = 0; col < 5; col++) {
      const angle = col * 2.4;
      data.push((col+.5)*tileWidth, (row+1)*tileHeight-atlasBottom, atlasUnit, 1, score, angle, 1, angle);
    }
  }
  return new Float32Array(data);
}

export function useOverview(count: number, moving: boolean, coarse: boolean): boolean {
  return count > (moving ? 10 : coarse ? 24 : 48);
}

export const overviewVertex = `#version 300 es
layout(location=0) in vec2 corner;
layout(location=3) in vec4 anchor;
layout(location=4) in vec4 style;
uniform vec2 size;
uniform float pitch, time, growth;
uniform int appa, skip;
out vec2 uv;
flat out float light;
void main() {
  if (gl_InstanceID == skip) { gl_Position = vec4(2.,2.,0.,1.); return; }
  float col = gl_InstanceID == appa ? 4. : mod(floor(style.w/2.4+.5),4.);
  float row = style.x == -2. ? 3. : style.x == -1. ? 2. : style.x < 3. ? 1. : 0.;
  uv = (vec2(col,3.-row) + corner) / vec2(5.,4.);
  light = style.z;
  vec2 delta = (corner*vec2(${tileWidth}.,${tileHeight}.) - vec2(${tileWidth/2}.,${atlasBottom}.)) / ${atlasUnit}.;
  float h = (2.25*anchor.w*sin(pitch)+.26*cos(pitch))/${2.25*Math.sin(1)+.26*Math.cos(1)};
  if (time > 0. && row != 3.) {
    float beat = sin(time*(row == 1. ? 4.3 : 2.33)+style.w);
    delta.x += delta.y*beat*(row == 1. ? .14 : .036);
    h *= 1.+.024*beat;
  }
  vec2 xy = anchor.xy + anchor.z*vec2(delta.x,-delta.y*h*growth);
  gl_Position = vec4(xy/size*vec2(2.,-2.)+vec2(-1.,1.),.5-anchor.y/size.y*.65,1.);
}`;

export const overviewFragment = `#version 300 es
precision highp float;
uniform sampler2D atlas;
in vec2 uv;
flat in float light;
out vec4 color;
void main() {
  vec4 texel = texture(atlas,uv);
  if (texel.a < .35) discard;
  color = vec4(texel.rgb*light,texel.a);
}`;
