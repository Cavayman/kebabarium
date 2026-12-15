import type { PlaceSummary } from '@kebabarium/shared';
import type { MapProvider } from './map-provider';
import { wrapMesh } from './wrap-mesh';
import { Graphics, profiles, pixelRatio, zoomMagic } from '../ninja/graphics';
import { atlasHeight, atlasInstances, atlasLeader, atlasPitch, atlasWidth, eliteScore, overviewFragment, overviewVertex, useOverview } from './wrap-overview';

const vertex = `#version 300 es
layout(location=0) in vec3 pos;
layout(location=1) in vec3 tint;
layout(location=2) in float part;
layout(location=3) in vec4 anchor; // x, y, width, height multiplier
layout(location=4) in vec4 style; // rating, rotation, brightness, phase
uniform vec2 size;
uniform float pitch, time, growth;
uniform float magicStrength;
uniform int reacting, appa;
uniform bool baking;
uniform float bounce, reactionAge;
out vec3 rgb;
out vec3 local;
out vec2 facing;
out vec3 viewPos;
flat out float palette;
flat out float pixel;
flat out vec4 expression; // face visibility, blink, wink, brightness
flat out float material;
flat out float rating;
void main() {
  rating = style.x;
  palette = (baking ? gl_InstanceID % 5 == 4 : gl_InstanceID == appa) ? 4. : mod(floor(style.w / 2.4 + .5), 4.);
  int poseFrame = baking ? (gl_InstanceID % 15) / 5 : 0;
  pixel = 1. / anchor.z;
  material = part;
  local = pos;
  vec3 p = pos;
  viewPos = pos;
  bool arm = part == 9. || part == 15.;
  if (part == 15.) p = vec3(.37*sign(pos.x),-.49,.971);
  rgb = tint;
  bool zombie = rating >= 0. && rating < 3.;
  bool reactingNow = gl_InstanceID == reacting;
  float cycle = mod(time + style.w,10.8);
  // The bow charges a spell, then the right paw releases it. Taps cast immediately.
  bool awake = time > 0. && style.z > .5 && !zombie && rating != -2.;
  float castAge = reactingNow ? reactionAge : (cycle-3.05)/1.8;
  float spell = awake && (anchor.z >= 13. || reactingNow)
    ? magicStrength*smoothstep(0.,.22,castAge)*(1.-smoothstep(.76,1.,castAge)) : 0.;
  if (part == 19.) {
    if (spell <= .01) { gl_Position = vec4(2.,2.,0.,1.); return; }
    local.z = castAge;
    vec2 center = vec2(.96,-1.48*anchor.w*sin(pitch));
    vec2 xy = anchor.xy + anchor.z*(center + .68*sqrt(spell)*pos.xy);
    gl_Position = vec4(xy/size*vec2(2.,-2.)+vec2(-1.,1.),-.74,1.);
    return;
  }
  if (part == 17. || part == 18.) {
    if (spell <= .01) { gl_Position = vec4(2.,2.,0.,1.); return; }
    float a = castAge*8. + style.w;
    p.xy = mat2(cos(a),sin(a),-sin(a),cos(a))*p.xy;
    p *= spell*smoothstep(.15,.39,castAge);
    p.x += .99 + .1*sin(a);
    p.z += (1.55+.14*castAge)*anchor.w + .08*sin(a*2.);
    vec2 xy = anchor.xy + anchor.z*vec2(p.x,-p.z*sin(pitch)-p.y*cos(pitch));
    gl_Position = vec4(xy/size*vec2(2.,-2.)+vec2(-1.,1.),-.78-p.z*.025,1.);
    rgb = part == 18. ? vec3(1.,.91,.42) : tint*1.22;
    return;
  }
  if (part == 16.) {
    if (gl_InstanceID != reacting || rating == -2. || reactionAge >= .7) {
      gl_Position = vec4(2.,2.,0.,1.);
      return;
    }
    local.z = reactionAge/.7;
    vec2 center = vec2(0., -1.24*anchor.w*sin(pitch));
    vec2 xy = anchor.xy + anchor.z*(center + vec2(1.93,1.55*anchor.w)*pos.xy);
    gl_Position = vec4(xy/size*vec2(2.,-2.)+vec2(-1.,1.), .94, 1.);
    return;
  }
  if (part == 10.) {
    // Only a selected wrap or a nearby favourite blows a kiss.
    float age = mod(time + style.w, 5.4) - 3.;
    float kiss = rating >= 4.6 && anchor.z > 14. && time > 0. && style.z >= 1.
      ? sin(3.14159*clamp(age/.92,0.,1.)) : 0.;
    if (reactingNow || cycle < 5.4) kiss = 0.;
    if (kiss < .01) { gl_Position = vec4(2.,2.,0.,1.); return; }
    vec2 center = vec2(.90+.12*age, -1.33*anchor.w*sin(pitch)-age*.74);
    vec2 xy = anchor.xy + anchor.z*(center + vec2(pos.x,-pos.z)*sqrt(kiss));
    gl_Position = vec4(xy/size*vec2(2.,-2.)+vec2(-1.,1.), -.7, 1.);
    return;
  }
  if (part >= 7.) {
    if (rating == -2. || anchor.z < 12.) { gl_Position = vec4(2.,2.,0.,1.); return; }
    if (part < 11.) {
      // Soft, even light across both mirrored ears.
      rgb = mix(tint,part == 7. ? vec3(1.,.87,.61) :
        part == 8. ? vec3(1.,.45,.57) : vec3(1.,.94,.83),.72);
    }
    if (part == 14. && !zombie) { gl_Position = vec4(2.,2.,0.,1.); return; }
    if (part == 12. || part == 13.) {
      // Keep the silhouette compact at city scale.
      if (anchor.z < 11.) { gl_Position = vec4(2.,2.,0.,1.); return; }
      float reach = max(0.,-pos.x-.59);
      float wind = time > 0. ? time*4.5 + style.w : 0.;
      p.z += reach*.20*sin(wind - reach*9. + part);
    }
  } else if (part >= 5.) {
    if (rating < 0. || rating >= 3.) { gl_Position = vec4(2.,2.,0.,1.); return; }
    float a = time * (part == 5. ? 4. : -3.) + style.w + part;
    p += vec3(.66*cos(a), .49*sin(a), 2.85+.26*sin(2.*a));
  } else {
    if (rating < 3.) rgb = mix(rgb,vec3(dot(rgb, vec3(.3,.6,.1))),rating < 0. ? .93 : .62);
    if (rating >= 0. && rating < 3.) {
      rgb *= vec3(.76,.82,.54);
    }
    if (part == 4. && rating >= 0. && rating < 4.) p.z = 1.92 + .55*(p.z-1.92);
  }
  if (part == 4. && rating >= ${eliteScore}) {
    p.z += .32*max(0.,p.z-1.91);
    p.xy *= 1.12;
  }
  float c = cos(style.y), s = sin(style.y);
  if (part < 7.) p.xy = mat2(c,s,-s,c) * p.xy;
  facing = p.xy;
  if (part == 1.) facing.x *= .79;
  // Rounder head, tapered sleeve. Keep the rolled rim and toppings together.
  if (part < 5. && rating != -2.) p.xy *= 1. + .14*smoothstep(.65,1.48,p.z);
  if (palette == 4.) {
    if (part == 1.) p.x *= 1. + .12*smoothstep(.98,1.23,p.z)*(1.-smoothstep(1.42,1.69,p.z));
    if (part == 7. || part == 8.) p.z = 1.72 + .84*(p.z-1.72);
  } else if (part == 7. || part == 8.) {
    float tip = max(0., p.z-1.72);
    if (palette == 1.) { p.z -= tip*.46; p.x += sign(p.x)*.27*tip; }
    if (palette == 2.) { p.z += tip*.31; p.x -= sign(p.x)*.22*tip; }
    if (palette == 3. && p.x < 0.) p.z -= .38*tip;
  }
  if (zombie && part != 5. && part != 6. && part != 14.) {
    p.z += .12;
    if (arm) {
      p.x += sign(pos.x)*.14;
      p.y -= .32;
      p.z += .37;
    }
  }
  float pulse = gl_InstanceID == reacting ? bounce : 0.;
  float visible = rating == -2. ? 0. : smoothstep(7.,13.,anchor.z);
  float blink = 0., lean = 0., breath = 0.;
  if (visible > 0. && time > 0. && style.z > .5) {
    float phase = mod(time + style.w, 5.4);
    blink = 1. - smoothstep(.04,.18,abs(phase - .5));
    float beat = sin(phase * 2.3271);
    breath = .018 * beat * visible;
    lean = .05 * visible * (1. - smoothstep(.0,.8,abs(phase-.6)));
    if (sin(style.w) < 0.) lean *= -1.;
    if (part == 7. || part == 8.) {
      // A quick flick from the base, alternating left and right.
      float flick = max(0.,1.-abs(phase-(pos.x < 0. ? .48 : .76))*4.);
      float tip = max(0.,pos.z-1.74);
      p.x += sign(pos.x)*tip*(.20*flick + .13*pulse);
      p.z -= tip*.17*flick;
    }
    if (zombie) {
      // Side-to-side weight shift and opposite arms. No map displacement.
      float stride = sin(time*4.3 + style.w);
      float stepSide = sign(pos.x)*stride;
      lean = .16*stride;
      breath = -.085*abs(stride);
      if (part == 14.) {
        float lift = max(0.,stepSide);
        p.z += .23*lift;
        p.y -= .18*lift;
        lean = 0.;
        breath = 0.;
      }
      if (arm) {
        p.z -= .19*stepSide;
        p.y += .13*stepSide;
      }
    } else {
      // Alternate a paws-together bow with a left or right ninja stance.
      float pose = (1.-smoothstep(.28,.80,abs(mod(cycle,5.4)-2.65)))*visible;
      float side = palette < 2. ? 1. : -1.;
      if (cycle < 5.4) {
        breath -= .155*pose;
        blink = max(blink,pose);
        if (arm) {
          p.x -= sign(pos.x)*.25*pose;
          p.y -= .17*pose;
          p.z += .12*pose;
        }
      } else {
        lean -= side*.135*pose;
        if (arm) {
          p.x += sign(pos.x)*.42*pose;
          p.z += (pos.x*side > 0. ? .57 : -.17)*pose;
        }
      }
      // Two quick training squats with alternating paw raises, feet on the pin.
      float training = max(0.,1.-abs(cycle-5.76)*3.2) + max(0.,1.-abs(cycle-6.51)*3.2);
      training = smoothstep(0.,1.,training)*visible;
      float lead = cycle < 6.1 ? -1. : 1.;
      breath -= .20*training;
      lean += .12*lead*training;
      if (arm) {
        if (pos.x*lead > 0.) p += vec3(.38*lead,-.12,.51)*training;
        if (pos.x > 0.) {
          p = mix(p,vec3(.88,-.33,1.29) + (part == 9. ? pos-vec3(.37,-.49,.971) : vec3(0.)),spell);
        } else {
          p.x += .18*spell;
          p.y -= .22*spell;
        }
      }
    }
  }
  if (poseFrame > 0) {
    float side = poseFrame == 1 ? -1. : 1.;
    if (zombie && part == 14. && pos.x*side > 0.) p.z += .26;
    if (arm) {
      if (zombie) p.z += .19*side*sign(pos.x);
      else if (poseFrame == 1) p += vec3(-sign(pos.x)*.25,-.17,.12);
      else p += vec3(sign(pos.x)*.42,0.,pos.x*(palette < 2. ? 1. : -1.) > 0. ? .57 : -.17);
    }
    if (!zombie && poseFrame == 1) blink = 1.;
  }
  if (part == 15.) {
    // Align the cuff to the animated paw while keeping the shoulder fixed.
    vec3 shoulder = vec3(.31*sign(pos.x),-.19,zombie ? .97 : .85);
    vec3 axis = normalize(p-shoulder);
    vec3 u = normalize(cross(axis,vec3(0.,0.,1.)));
    vec3 v = cross(axis,u);
    p = mix(shoulder,p,pos.z) + (.12-.022*pos.z)*(u*cos(pos.y)+v*sin(pos.y));
  }
  expression = vec4(visible,blink,smoothstep(.08,.55,pulse),style.z);
  // Bend around the base so the pin stays on its geographic position.
  p.x += (lean + .085*pulse)*p.z;
  p.z *= anchor.w * growth * (1. + pulse*.13 + breath);
  p.xy *= 1. - .08*pulse;
  rgb *= 1. + .2*pulse;
  vec2 xy = anchor.xy + anchor.z*vec2(p.x, -p.z*sin(pitch) - p.y*cos(pitch));
  float depth = anchor.y + anchor.z * (p.z*cos(pitch)-p.y*sin(pitch));
  viewPos = vec3(p.x, p.z*sin(pitch)+p.y*cos(pitch), p.z*cos(pitch)-p.y*sin(pitch));
  gl_Position = vec4(xy/size*vec2(2.,-2.)+vec2(-1.,1.), .5-depth/size.y*.65, 1.);
  rgb *= style.z;
}`;

const fragment = `#version 300 es
precision highp float;
in vec3 rgb;
in vec3 local;
in vec2 facing;
in vec3 viewPos;
flat in float palette;
flat in float pixel;
flat in vec4 expression;
flat in float material;
flat in float rating;
out vec4 color;

float paint(float distanceToEdge) {
  return 1. - smoothstep(-.58*pixel, .58*pixel, distanceToEdge);
}

vec3 scarf() {
  if (rating >= ${eliteScore}) return vec3(1.,.72,.06);
  if (rating >= 0. && rating < 3.) return vec3(.63,1.,.12);
  if (palette == 4.) return vec3(.23,.63,1.);
  return palette < 1. ? vec3(1.,.45,.045) : palette < 2. ? vec3(1.,.19,.40)
       : palette < 3. ? vec3(.08,.91,.79) : vec3(.67,.42,1.);
}

vec3 headband() {
  vec2 uv = vec2(abs(local.x),local.z-1.79);
  vec3 navy = vec3(.10,.085,.21);
  vec3 cloth = mix(navy,scarf(),paint(.096-abs(uv.y)));
  if (local.y < 0.) {
    // Brushed metal badge with three toes and a central paw pad.
    float plate = length(max(abs(uv)-vec2(.16,.069),0.))-.038;
    vec3 silver = mix(vec3(.56,.64,.78),vec3(1.,.98,.91),smoothstep(-.11,.09,uv.y+.3*local.x));
    float pad = length(vec2(uv.x*.77,uv.y+.036))-.042;
    float toes = min(length(uv-vec2(.069,.029)),length(uv-vec2(0.,.061)))-.024;
    vec3 badge = mix(silver,navy,paint(min(pad,toes)));
    cloth = mix(cloth,badge,paint(plate));
  }
  return cloth*expression.w;
}

// The paper folds into a V above the sash. A repeating four-point star
// print fades out before the individual details become subpixel.
vec3 paper(vec3 light) {
  vec3 dye = scarf();
  vec3 ivory = vec3(1.,.96,.82);
  vec3 plum = vec3(.18,.16,.32);
  if (palette == 0.) plum = vec3(.42,.12,.085);
  if (palette == 1.) plum = vec3(.66,.17,.34);
  if (palette == 2.) plum = vec3(.04,.34,.35);
  if (palette == 3.) plum = vec3(.33,.20,.60);
  float x = abs(facing.x);
  float z = local.z;
  if (material == 3.) {
    vec3 sash = mix(dye,ivory,paint(.078-abs(z-.345)));
    if (facing.y < 0.) {
      float diamond = x + abs(z-.345);
      sash = mix(sash,vec3(1.,.77,.19),paint(diamond-.114));
      sash = mix(sash,ivory,paint(diamond-.057));
    }
    return light*sash;
  }
  float fold = z - .54 - x*1.22;
  if (palette == 4. && fold > .055) return light*vec3(.96,.96,1.);
  vec3 cloth = mix(plum, plum*.54, paint(-fold));
  vec2 tile = fract(vec2(facing.x*3.4,z*3.6)+.5)-.5;
  float star = min(abs(tile.x),abs(tile.y))*1.9 + max(abs(tile.x),abs(tile.y));
  cloth = mix(cloth,dye,.72*paint((star-.27)*.22)*smoothstep(.0,.9,expression.x));
  cloth = mix(cloth,dye,paint(abs(fold)-.074));
  cloth = mix(cloth,ivory,paint(abs(fold+.092)-.014));
  return light*cloth;
}

// Appa's smoky mask, plush cream chin and very unimpressed blue eyes.
vec3 appaFace(vec2 f) {
  vec2 q = vec2(abs(f.x), f.y);
  vec3 fur = mix(vec3(.43,.415,.45),vec3(.82,.81,.80),smoothstep(.18,.52,length(q)));
  fur = mix(fur,vec3(.96,.94,.90),1.-smoothstep(-.31,-.16,f.y));
  vec3 ink = vec3(.085,.075,.12);
  float muzzle = length((q-vec2(.082,-.112))*vec2(.73,1.));
  fur = mix(fur,vec3(.69,.67,.68),.7*(1.-smoothstep(.04,.13,muzzle)));
  vec2 eye = q-vec2(.212,.054);
  eye.y -= .23*eye.x;
  float shut = max(expression.y, f.x > 0. ? expression.z : 0.);
  float lid = .036-.068*shut;
  float outline = max(length(eye*vec2(.79,1.))-.105,eye.y-lid);
  fur = mix(fur,ink,paint(outline));
  float iris = max(length(eye+vec2(.0,.015))-.074,eye.y-lid+.022);
  vec3 blue = mix(vec3(.49,.83,1.),ink,paint(abs(eye.x)-.028));
  blue = mix(blue,vec3(1.),paint(length(eye-vec2(.039,-.014))-.018));
  fur = mix(fur,blue,paint(iris)*(1.-shut));
  float nose = max(q.y+.039,q.x-.82*(q.y+.118));
  float mouth = max(abs(q.y+.14-.19*abs(q.x-.075))-.013,q.x-.131);
  fur = mix(fur,ink,paint(min(nose,mouth)));
  float whiskers = abs(abs(q.y+.124)-.027-.13*(q.x-.24));
  fur = mix(fur,vec3(.97),.8*paint(max(whiskers-.009,abs(q.x-.32)-.104)));
  return fur*expression.w;
}

// Cel lighting in camera space. Round surfaces use continuous normals so
// the shadow boundary doesn't jump between facets when the camera turns.
vec3 celShade(vec3 base, vec3 normal) {
  float detail = 1.-smoothstep(.024,.060,pixel);
  bool face = material == 1.;
  bool band = material == 11.;
  bool sleeve = material == 2. || material == 3.;
  bool roundPart = face || band || sleeve || material == 9.;
  if (face || band || sleeve) {
    vec2 radial = facing;
    if (face) radial.x /= .79;
    float lift = face ? (local.z-1.38)*1.45 : 0.;
    normal = normalize(vec3(radial.x, lift, max(.02,-radial.y)));
  } else if (material == 9.) {
    normal = normalize(vec3(local.x-sign(local.x)*.37,local.z-.971,-local.y-.49));
  }
  float light = dot(normal,vec3(-.62,.57,.54));
  float aa = min(.12,pixel*1.65);
  float mid = smoothstep(.04-aa,.04+aa,light);
  float bright = smoothstep(.74-aa,.74+aa,light);
  vec3 tint = mix(vec3(.66,.63,.81),vec3(1.,.98,1.),mid);
  vec3 shaded = base * (tint + bright*vec3(.10,.075,.045));
  // Cool reflected edge opposite the warm key light.
  float rim = (1.-smoothstep(.18,.46,normal.z))*smoothstep(.42,.84,normal.x);
  shaded += rim*vec3(.20,.25,.34)*expression.w;
  if (face) {
    float brim = 1.584 + .065*abs(normal.x) + .029*normal.x;
    shaded *= mix(vec3(1.),vec3(.70,.65,.82),smoothstep(brim-pixel,brim+pixel,local.z));
    float cheek = length(vec2(abs(facing.x)-.34,(local.z-1.34)*1.85));
    shaded += vec3(.26,.17,.14)*paint(cheek-.039)*detail*expression.w;
  }
  if (band) {
    float shine = abs(local.x+.08-.47*(local.z-1.79));
    shaded += vec3(.30,.33,.38)*paint(shine-.023)*detail*expression.w;
  }
  if (sleeve) shaded *= 1.-.36*smoothstep(.74,.94,local.z);
  // Ink along silhouettes and the edge of the forehead protector.
  float ink = (1.-smoothstep(.12,.33,normal.z))*(roundPart ? 1. : .45);
  if (band) ink = max(ink,paint(.125-abs(local.z-1.79)));
  shaded = mix(shaded,vec3(.095,.055,.16)*expression.w,ink*.88*detail);
  return mix(base,shaded,.40+.60*detail);
}

void main() {
  vec3 col = rgb;
  vec3 geometric = cross(dFdx(viewPos),dFdy(viewPos));
  if (material == 19.) {
    vec2 q = local.xy;
    float t = local.z;
    float ring = length(vec2(q.x, q.y*3.4));
    float jag = .046*sin(29.*q.y+39.*t)+.038*sin(51.*q.y-31.*t);
    float arc = abs(abs(q.x+jag)-(.32+.24*q.y+.09*sin(t*21.)));
    float bolt = max(arc,abs(q.y+.36)-.35);
    float d = min(abs(ring-.81-jag*.5)*.54,min(abs(ring-.47),bolt));
    float orb = length(q-vec2(0.,-.36))-.26*(1.-smoothstep(.16,.36,t));
    if (t < .36) d = min(d,orb);
    if (d > .058) discard;
    color = vec4(mix(vec3(.91,1.,1.),vec3(.08,.5,1.),smoothstep(.008,.058,d)),1.);
    return;
  }
  if (material == 7. || material == 9.) {
    if (palette == 0.) col = vec3(1.,.48,.13)*expression.w;
    if (palette == 1.) col = vec3(1.,.91,.95)*expression.w;
    if (palette == 2.) col = vec3(.16,.20,.31)*expression.w;
    if (palette == 3.) col = vec3(.71,.66,.92)*expression.w;
  }
  if (palette == 4.) {
    if (material == 7.) col = vec3(.36,.34,.38)*expression.w;
    if (material == 8.) col = vec3(.56,.46,.51)*expression.w;
    if (material == 9.) col = vec3(.84,.83,.86)*expression.w;
    if (material == 0. && local.z < 1.94) col = vec3(.84,.82,.8)*expression.w;
  }
  if (material == 16.) {
    // Tapered ink strokes race outwards behind the silhouette.
    float r = length(local.xy);
    if (r < .39 || r > 1.) discard;
    float sector = atan(local.y,local.x)*3.819719;
    float seed = fract(floor(sector)*.618034);
    float t = local.z;
    float start = .39 + seed*.16 + t*.38;
    float end = start + (.19+.27*seed)*(1.-t*t);
    float width = (.08+.07*seed)*(1.-smoothstep(start,end,r))*(1.-t);
    if (r <= start || abs(fract(sector)-.5) >= width) discard;
    color = vec4(mix(scarf(),vec3(1.,.96,.8),step(.58,seed)),1.);
    return;
  }
  if (material == 1.) {
    float u = atan(local.y,local.x);
    float grill = abs(fract(local.z*4. + .86*sin(u))-.5);
    col *= mix(.54,1.,smoothstep(.02,.15,grill));
    // Draw on the front of the flatbread, independent of the camera bearing.
    if (expression.x > 0. && facing.y < 0.) {
      vec2 f = vec2(facing.x, local.z - 1.423 + .36*facing.x*facing.x);
      float mask = expression.x * (1. - smoothstep(.225,.30,abs(f.y)));
      vec3 faceTint = rating >= 0. && rating < 3. ? vec3(.70,.93,.61) : vec3(1.,.91,.74);
      vec3 skin = mix(col, mix(rgb,faceTint*expression.w,.60), .96);
      if (rating >= 3. && palette != 4.) {
        // Ginger tabby, snow cat, tuxedo and a violet calico.
        vec3 coat = palette == 0. ? vec3(1.,.56,.14) : palette == 1. ? vec3(1.,.94,.96)
                  : palette == 2. ? vec3(.13,.16,.24) : vec3(.75,.68,.98);
        if (palette == 3. && length((f-vec2(-.24,.12))*vec2(.84,1.)) < .21) coat = vec3(.38,.24,.57);
        float bib = paint(abs(f.x)*.62+f.y-.018);
        skin = mix(coat,vec3(1.,.94,.83),bib)*expression.w;
      }
      vec3 ink = vec3(.125,.045,.105)*expression.w;
      bool sad = rating >= 0. && rating < 3.;
      vec2 cheek = vec2(abs(f.x)-.308,(f.y+.096)*1.48);
      float blush = 1.-smoothstep(.025,.135,length(cheek));
      skin = mix(skin, vec3(1.,.18,.34)*expression.w, .84*blush);
      skin = mix(skin, vec3(1.,.8,.73)*expression.w, blush*paint(abs(abs(cheek.x-.22*cheek.y)-.028)-.009));
      float shut = max(expression.y, f.x > 0. ? expression.z : 0.);
      if (palette == 3. && !sad && rating < ${eliteScore}) shut = 1.;
      vec2 eye = vec2(abs(f.x)-.199,f.y-.046);
      float radius = length(eye*vec2(1.,.76));
      float lid = length(vec2(eye.x,eye.y-.036+abs(eye.x)*.64)*vec2(.35,1.))-.034;
      skin = mix(skin,ink,paint(mix(radius-.116,lid,shut)));
      vec3 iris = palette == 2. ? vec3(.16,.86,.82) : vec3(1.,.49,.15);
      float glow = paint(radius-.096)*smoothstep(.012,.108,-eye.y);
      skin = mix(skin,iris*expression.w,glow*(1.-shut));
      eye.x *= sign(f.x);
      vec2 glint = abs(eye-vec2(-.033,.055));
      float shine = min(length(glint)-.041,length(eye-vec2(.048,-.042))-.020);
      shine = min(shine,max(glint.x,glint.y)+1.9*min(glint.x,glint.y)-.069);
      skin = mix(skin,vec3(expression.w),(1.-shut)*paint(shine));
      if (!sad && palette == 2.) {
        skin = mix(skin,vec3(.19,1.,.92)*expression.w,paint(abs(radius-.095)-.019)*(1.-shut));
      }
      if (rating >= ${eliteScore} || (sad && f.x > 0.)) {
        vec3 energy = sad ? vec3(.86,1.,.13) : vec3(.14,1.,1.);
        skin = mix(skin, energy*expression.w, paint(radius-.082)*(1.-shut));
        skin = mix(skin,ink,paint(max(abs(eye.x)-.016,radius-.058))*(1.-shut));
      }
      if (sad && f.x < 0.) {
        float crossEye = max(abs(abs(eye.x)-abs(eye.y))-.031,max(abs(eye.x),abs(eye.y))-.09);
        skin = mix(skin,ink,paint(crossEye));
        skin = mix(skin,faceTint*expression.w,paint(radius-.12)*(1.-paint(crossEye)));
      }
      // Cat smile, or a little frown for a poorly rated wrap.
      float curve = sad ? .026-5.*f.x*f.x : 13.*pow(abs(abs(f.x)-.049),2.)-.012;
      float smile = max(abs(f.y+.106-curve)-.022,abs(f.x)-.098);
      if (!sad && (palette == 0. || expression.z > .35)) {
        float mouth = length(vec2(f.x,(f.y+.133)*.89));
        skin = mix(skin,ink,paint(mouth-.079));
        skin = mix(skin,vec3(1.,.31,.46)*expression.w,paint(max(mouth-.057,-f.y-.193+abs(f.x)*.5)));
      } else {
        skin = mix(skin,ink,paint(smile));
      }
      float nose = length(vec2(f.x,(f.y+.048)*1.4));
      skin = mix(skin,vec3(.60,.21,.26)*expression.w,paint(nose-.035));
      vec2 whisker = vec2(abs(f.x)-.376,f.y+.059);
      float stripes = abs(abs(whisker.y)-.039-.25*whisker.x);
      skin = mix(skin,ink,.8*paint(max(stripes-.013,abs(whisker.x)-.061)));
      if ((palette == 0. && !sad) || rating >= ${eliteScore}) {
        // The tabby takes this extremely seriously.
        vec2 tab = vec2(abs(f.x),f.y);
        float brow = max(abs(tab.y-.075-.48*(tab.x-.12))-.026,abs(tab.x-.20)-.123);
        float stripes = abs(abs(tab.y+.01-.49*(tab.x-.37))-.045)-.018;
        skin = mix(skin,ink,paint(min(brow,max(stripes,.324-tab.x))));
      }
      col = palette == 4. ? appaFace(f) : mix(col,skin,mask);
    }
  }
  if (material == 2. || material == 3.) {
    col = rating == -2. ? rgb*.55 : paper(rgb);
  }
  if (material == 9. && local.y < -.49) {
    vec2 paw = vec2(abs(local.x)-.37,local.z-.971);
    float beans = min(length(vec2(abs(paw.x)-.054,paw.y-.046))-.024,
                      length(vec2(paw.x,(paw.y+.026)*1.22))-.052);
    col = mix(col,vec3(1.,.46,.57)*expression.w,paint(beans));
  }
  if (material == 10.) {
    col = mix(vec3(1.,.21,.44),vec3(1.,.64,.78),smoothstep(-.09,.19,local.z));
    col = mix(col,vec3(1.,.97,.95),paint(length(local.xz-vec2(-.115,.09))-.034));
  }
  if (material == 11.) col = headband();
  if (material == 12. || material == 13.) col = scarf()*expression.w*(material == 12. ? 1. : .74);
  if (material == 15.) col = mix(vec3(.21,.19,.35),scarf(),smoothstep(.58,.68,local.z))*expression.w;
  if (material <= 15. && material != 5. && material != 6. && material != 10. && rating != -2.) {
    col = celShade(col,normalize(geometric));
  }
  if (rating >= ${eliteScore} && (material == 4. || material == 8.)) {
    col = mix(vec3(1.,.43,.015),vec3(1.,1.,.57),smoothstep(1.93,2.45,local.z))*expression.w;
  }
  if (rating >= 0. && rating < 3. && material != 5. && material != 6.) {
    col = mix(col,vec3(.41,.95,.54)*dot(col,vec3(.3,.6,.1)),.54);
  }
  color = vec4(col,1.);
}`;

export function wrapScale(p: PlaceSummary): number {
  if (p.status === 'dead') return 0.38;
  if (p.score == null) return 0.83;
  // Preserve faces on the shortest wraps. Spread out the crowded 4–5 range.
  return .85 + .12 * Math.max(0, p.score - 3) + .31 * Math.max(0, p.score - 4);
}

export function wrapBase(zoom: number, count: number): number {
  // Dense cities need smaller pins at overview, but the same close-up detail.
  const street = Math.max(0, Math.min(1, (zoom - 12.4) / 3));
  const city = count > 100 ? 16 + 8 * street : 24;
  return Math.min(56, Math.max(9, city * 2 ** ((zoom - 12.4) * .46)));
}

export function wrapWidth(p: PlaceSummary, base: number, screenY: number, selected: boolean): number {
  const perspective = .88 + .24 * Math.max(0, Math.min(1, screenY));
  const score = p.status === 'dead' ? 0 : (p.score ?? 0);
  const bonus = .18 * Math.max(0, score - 4);
  return base * perspective * (1 + bonus) * (selected ? 1.10 : 1);
}

interface Hit {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

function linkProgram(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const error = [gl.getProgramInfoLog(program), ...(gl.getAttachedShaders(program) ?? [])
      .map(shader => gl.getShaderInfoLog(shader))].filter(Boolean).join('\n');
    gl.deleteProgram(program);
    throw Error(error || 'Shader link failed');
  }
  return program;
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
  private readonly magicStrength: WebGLUniformLocation | null;
  private zoomArmed = true;
  private near = 0;
  private readonly growth: WebGLUniformLocation | null;
  private readonly reacting: WebGLUniformLocation | null;
  private readonly appa: WebGLUniformLocation | null;
  private readonly bounce: WebGLUniformLocation | null;
  private readonly reactionAge: WebGLUniformLocation | null;
  private readonly size: WebGLUniformLocation | null;
  private readonly pitch: WebGLUniformLocation | null;
  private readonly coarse = matchMedia('(pointer: coarse)').matches;
  private readonly overview: WebGLProgram;
  private readonly atlas: WebGLTexture;
  private readonly uniforms: Record<string, WebGLUniformLocation | null>;
  private leader = -1;
  private featured = -1;
  private movingUntil = 0;
  private selected: number | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private gl: WebGL2RenderingContext,
    private graphics: Graphics,
  ) {
    this.program = linkProgram(gl,vertex,fragment);
    this.overview = linkProgram(gl,overviewVertex,overviewFragment);
    this.uniforms = Object.fromEntries(['size','pitch','time','growth','appa','skip','aura']
      .map(name => [name, gl.getUniformLocation(this.overview,name)]));
    gl.useProgram(this.program);
    this.clock = gl.getUniformLocation(this.program, 'time');
    this.magicStrength = gl.getUniformLocation(this.program,'magicStrength');
    this.growth = gl.getUniformLocation(this.program, 'growth');
    this.reacting = gl.getUniformLocation(this.program, 'reacting');
    this.appa = gl.getUniformLocation(this.program, 'appa');
    this.bounce = gl.getUniformLocation(this.program, 'bounce');
    this.reactionAge = gl.getUniformLocation(this.program, 'reactionAge');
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
    // Both programs need an active per-vertex attribute for WebGL instancing.
    const geometry = new Float32Array(mesh.length + 6 * 7);
    geometry.set(mesh);
    [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]].forEach((xy, i) =>
      geometry.set(xy, mesh.length + i * 7));
    gl.bufferData(gl.ARRAY_BUFFER, geometry, gl.STATIC_DRAW);
    attr(0, 3, 7, 0);
    attr(1, 3, 7, 3);
    attr(2, 1, 7, 6);
    this.instances = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    attr(3, 4, 8, 0, 1);
    attr(4, 4, 8, 4, 1);
    // Bake all variants before the canvas is presented, then reuse the same
    // instance buffer and camera projection for both drawing paths.
    canvas.width = atlasWidth;
    canvas.height = atlasHeight;
    gl.viewport(0,0,atlasWidth,atlasHeight);
    gl.uniform2f(this.size,atlasWidth,atlasHeight);
    gl.uniform1f(this.pitch,atlasPitch);
    gl.uniform1f(this.growth,1);
    gl.uniform1i(this.appa,atlasLeader);
    gl.uniform1i(this.reacting,-1);
    const variants = atlasInstances();
    gl.bufferData(gl.ARRAY_BUFFER,variants,gl.DYNAMIC_DRAW);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const baking = gl.getUniformLocation(this.program,'baking');
    gl.uniform1i(baking,1);
    gl.drawArraysInstanced(gl.TRIANGLES,0,this.vertices,variants.length/8);
    gl.uniform1i(baking,0);
    this.atlas = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D,this.atlas);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.copyTexImage2D(gl.TEXTURE_2D,0,gl.RGBA,0,0,atlasWidth,atlasHeight,0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  update(map: MapProvider, places: PlaceSummary[], zoom: number, dimmed: Set<number>, selected: number | null, moving = false): void {
    const { canvas, gl } = this;
    if (moving) this.movingUntil = performance.now() + 150;
    this.selected = selected;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = pixelRatio(this.graphics.quality(),w,h);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    const pitch = (Math.max(32, map.pitch()) * Math.PI) / 180;
    gl.useProgram(this.overview);
    gl.uniform2f(this.uniforms['size']!,w,h);
    gl.uniform1f(this.uniforms['pitch']!,pitch);
    gl.useProgram(this.program);
    gl.uniform2f(this.size, w, h);
    gl.uniform1f(this.pitch, pitch);
    const bearing = (map.bearing() * Math.PI) / 180;
    const base = wrapBase(zoom, places.length);
    let leader = -1;
    let featured = -1, nearest = Infinity;
    this.hits.length = 0;
    this.heights.clear();
    this.flies = false;
    this.awake = false;
    if (this.data.length < places.length * 8) this.data = new Float32Array(places.length * 8);
    for (const p of places) {
      const { x, y } = map.project(p);
      if (x < -100 || x > w + 100 || y < -42 || y > h + 340) continue;
      const width = wrapWidth(p, base, y / h, p.id === selected);
      const scale = wrapScale(p);
      const height = width * (2.25 * scale * Math.sin(pitch) + 0.26 * Math.cos(pitch));
      const rating = p.status === 'dead' ? -2 : (p.score ?? -1);
      if (rating >= 0 && rating < 3) this.flies = true;
      const light = dimmed.has(p.id) ? 0.32 : p.status === 'dead' ? 0.52 : p.id === selected ? 1.25 : 1;
      if (light >= 1 && rating !== -2) this.awake = true;
      const angle = p.id * 2.4;
      const offset = this.hits.length * 8;
      if (p.rank === 1 && p.status === 'open') leader = this.hits.length;
      if (p.status === 'open' && light >= 1 && x >= 0 && x < w && y >= 0 && y < h) {
        const distance = (x-w/2)**2 + (y-h/2)**2;
        if (distance < nearest) {
          nearest = distance;
          featured = this.hits.length;
        }
      }
      this.data[offset] = x;
      this.data[offset + 1] = y;
      this.data[offset + 2] = width;
      this.data[offset + 3] = scale;
      this.data[offset + 4] = rating;
      this.data[offset + 5] = angle + bearing;
      this.data[offset + 6] = light;
      this.data[offset + 7] = angle;
      this.hits.push({ id: p.id, x, y, w: rating !== -2 && width >= 12 ? width * 1.36 : width, h: height });
      this.heights.set(p.id, height);
    }
    this.leader = leader;
    this.featured = featured;
    this.near=zoomMagic(zoom);
    if(this.near<.35) this.zoomArmed=true;
    if(this.zoomArmed && this.near>.68 && featured>=0 && !this.reduced.matches && this.graphics.magic()>0) {
      this.activeId=this.hits[featured]!.id;
      this.reaction=performance.now();
      this.zoomArmed=false;
    }
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0,this.hits.length*8), gl.DYNAMIC_DRAW);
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
    const k = this.reduced.matches ? 1 : Math.min(1, (now - this.start) / 540);
    // Boot already shows the map while fading. Never collapse visible cats back to zero.
    const growth = 1 + .055*Math.sin(k*Math.PI);
    const time = this.reduced.matches ? 0 : now / 1000;
    const moving = now < this.movingUntil;
    const q=this.graphics.quality();
    const overview = q==='eco' ? this.hits.length>2 : useOverview(this.hits.length,moving,this.coarse && q!=='ultra');
    const active = t < 1 ? this.hits.findIndex(h => h.id === this.activeId) : -1;
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    let hero = -1;
    // One backdrop pass shared by the full mesh and cached models.
    gl.useProgram(this.overview);
    gl.uniform1f(this.uniforms['time']!,time);
    gl.uniform1f(this.uniforms['growth']!,growth);
    gl.uniform1i(this.uniforms['aura']!,1);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLES,this.vertices,6,this.hits.length);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.uniform1i(this.uniforms['aura']!,0);
    if (overview) {
      hero = active >= 0 ? active : this.selected != null ? this.hits.findIndex(h => h.id === this.selected) : this.leader;
      if (hero < 0 && !moving) hero = this.featured;
      gl.uniform1i(this.uniforms['appa']!,this.leader);
      gl.uniform1i(this.uniforms['skip']!,hero);
      gl.drawArraysInstanced(gl.TRIANGLES,this.vertices,6,this.hits.length);
    }
    gl.useProgram(this.program);
    if (!overview || hero >= 0) {
      gl.uniform1i(this.appa,overview ? (hero === this.leader ? 0 : -1) : this.leader);
      gl.uniform1i(this.reacting,overview && active >= 0 ? 0 : active);
      gl.uniform1f(this.bounce,Math.sin(t*3*Math.PI)*(1-t));
      gl.uniform1f(this.reactionAge,t);
      gl.uniform1f(this.clock,time);
      gl.uniform1f(this.magicStrength,this.graphics.magic()/100*(.9+.36*this.near));
      gl.uniform1f(this.growth,growth);
      if (overview) this.instanceOffset(hero);
      gl.drawArraysInstanced(gl.TRIANGLES,0,this.vertices,overview ? 1 : this.hits.length);
      if (overview) this.instanceOffset(0);
    }
    if(this.hits.length) this.graphics.frames.wraps++;
    if (document.hidden) return;
    if (moving) {
      // Camera events own the animation loop until the gesture settles.
      this.timer = window.setTimeout(this.paint, Math.ceil(this.movingUntil-now)+1);
    } else if (k < 1 || t < 1) this.frame = requestAnimationFrame(this.paint);
    else if ((this.flies || this.awake) && !this.reduced.matches) {
      // Align idle animation to display frames without stacking a timer
      // and a frame delay. Camera updates still paint immediately.
      const tick = (stamp: number) => {
        if (document.hidden) return;
        if (stamp - now >= 1000/profiles[q].fps-1) this.paint();
        else this.frame = requestAnimationFrame(tick);
      };
      this.frame = requestAnimationFrame(tick);
    }
  };

  private instanceOffset(index: number): void {
    const gl = this.gl;
    gl.vertexAttribPointer(3,4,gl.FLOAT,false,32,index*32);
    gl.vertexAttribPointer(4,4,gl.FLOAT,false,32,index*32+16);
  }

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
    this.gl.deleteTexture(this.atlas);
    this.gl.deleteProgram(this.overview);
  }
}
