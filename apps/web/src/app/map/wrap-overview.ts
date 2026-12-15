// One row per rating state, four outfits plus Appa. Rendered once on the
// GPU from the same mesh, with no readback or external sprite assets.
export const tileWidth = 112;
export const tileHeight = 160;
export const atlasWidth = tileWidth * 15;
export const atlasHeight = tileHeight * 5;
export const eliteScore = 4.7;
export const atlasPitch = 1;
export const atlasUnit = 40;
export const atlasBottom = 16;
export const atlasLeader = 4;

export function atlasInstances(): Float32Array {
  const data: number[] = [];
  for (const [row, score] of [4.5, 2, -1, -2, eliteScore].entries()) {
    // Three poses per outfit. The vertex shader bakes the same paw and ear positions used up close.
    for (let col = 0; col < 15; col++) {
      const angle = (col % 5) * 2.4;
      data.push((col+.5)*tileWidth, (row+1)*tileHeight-atlasBottom, atlasUnit, 1, score, angle, 1, angle);
    }
  }
  return new Float32Array(data);
}

export function useOverview(count: number, moving: boolean, coarse: boolean): boolean {
  return count > (moving ? 4 : coarse ? 6 : 9);
}

export const overviewVertex = `#version 300 es
layout(location=0) in vec2 corner;
layout(location=3) in vec4 anchor;
layout(location=4) in vec4 style;
uniform vec2 size;
uniform float pitch, time, growth;
uniform int appa, skip;
uniform bool aura;
flat out vec2 power;
out vec2 uv;
flat out float light;
void main() {
  bool elite = style.x >= ${eliteScore};
  bool zombie = style.x >= 0. && style.x < 3.;
  if (aura) {
    if ((!elite && !zombie) || style.z < .6) { gl_Position = vec4(2.,2.,0.,1.); return; }
    float beat = time > 0. ? time*(elite ? 3.6 : 2.1)+style.w : 0.;
    power = vec2(elite ? 1. : 0., beat);
    uv = vec2(corner.x*2.-1.,corner.y);
    light = smoothstep(8.,25.,anchor.z);
    float height = (2.25*anchor.w*sin(pitch)+.26*cos(pitch))*growth;
    vec2 xy = anchor.xy + anchor.z*vec2(uv.x*1.22, -height*(1.42*uv.y-.06));
    gl_Position = vec4(xy/size*vec2(2.,-2.)+vec2(-1.,1.),.9,1.);
    return;
  }
  if (gl_InstanceID == skip) { gl_Position = vec4(2.,2.,0.,1.); return; }
  float col = gl_InstanceID == appa ? 4. : mod(floor(style.w/2.4+.5),4.);
  float row = style.x == -2. ? 3. : style.x == -1. ? 2. : zombie ? 1. : elite ? 4. : 0.;
  float pose = 0.;
  light = style.z;
  vec2 delta = (corner*vec2(${tileWidth}.,${tileHeight}.) - vec2(${tileWidth/2}.,${atlasBottom}.)) / ${atlasUnit}.;
  float h = (2.25*anchor.w*sin(pitch)+.26*cos(pitch))/${2.25*Math.sin(1)+.26*Math.cos(1)};
  if (time > 0. && style.z > .5 && row != 3.) {
    float beat = sin(time*(row == 1. ? 4.3 : 2.33)+style.w);
    float cycle = mod(time + style.w, 5.4);
    float stance = 1.-smoothstep(.28,.8,abs(cycle-2.65));
    float leap = max(0.,sin(3.14159*clamp((cycle-.36)/.62,0.,1.)));
    if (zombie) {
      pose = beat > .32 ? 1. : beat < -.32 ? 2. : 0.;
      delta.x += delta.y*beat*.14;
      h *= 1.-.09*abs(beat);
    } else {
      bool bow = mod(time+style.w,10.8)<5.4;
      pose = stance > .55 ? (bow ? 1. : 2.) : leap > .55 ? 2. : 0.;
      delta.x += delta.y*(beat*.061 + (col < 2. ? 1. : -1.)*.12*stance);
      delta.y += leap*(elite ? .36 : .21);
      h *= 1.+.048*beat-(bow ? .13 : .042)*stance;
    }
  }
  uv = (vec2(col+5.*pose,4.-row) + corner) / vec2(15.,5.);
  vec2 xy = anchor.xy + anchor.z*vec2(delta.x,-delta.y*h*growth);
  gl_Position = vec4(xy/size*vec2(2.,-2.)+vec2(-1.,1.),.5-anchor.y/size.y*.65,1.);
}`;

export const overviewFragment = `#version 300 es
precision highp float;
uniform sampler2D atlas;
uniform bool aura;
flat in vec2 power;
in vec2 uv;
flat in float light;
out vec4 color;
void main() {
  if (aura) {
    bool gold = power.x > .5;
    float t = power.y;
    float y = uv.y;
    float x = uv.x + .035*sin(12.*y-t);
    float r = length(vec2(x*1.18,(y-.46)*2.));
    float edge = 1.-smoothstep(.6,1.,r);
    // Uneven flame tips for the awakened form, drifting spores for zombies.
    float wave = abs(fract(x*3.6+.18*sin(t+7.*x))-.5)*2.;
    float flame = .77+.22*wave-.48*abs(x)+.045*sin(9.*x+t);
    float fire = smoothstep(.0,.32,y)*(1.-smoothstep(flame-.065,flame,y));
    fire *= 1.-smoothstep(.54,.96,abs(x)+.32*abs(y-.5));
    float age = fract(t*.19+step(0.,x)*.45);
    vec2 q = abs(vec2(abs(x)-.67-.09*sin(t+5.*y),2.*(y-.22-.67*age)));
    float spark = gold ? max(q.x,q.y)+3.*min(q.x,q.y) : length(q);
    float flash = (1.-smoothstep(.065,.105,spark))*sin(age*3.14159);
    float alpha = light*min(1.,.52*edge+(gold ? .54*fire : .16*fire)+flash);
    vec3 hue = gold ? mix(vec3(1.,.29,.01),vec3(1.,.85,.16),fire) : vec3(.38,1.,.19);
    color = vec4(mix(hue,vec3(1.),flash)*alpha,alpha);
    return;
  }
  vec4 texel = texture(atlas,uv);
  if (texel.a < .35) discard;
  color = vec4(texel.rgb*light,texel.a);
}`;
