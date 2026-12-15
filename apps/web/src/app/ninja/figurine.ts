import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { costume } from './ninja';
import { profiles, type Quality } from './graphics';

type XYZ = [number, number, number];
const up = new T.Vector3(0,1,0);
const ink = '#17152e', suit = '#353451', gold = '#ffcf65', snow = '#fff3da';

// Build in local joint space. Each rigid part is one draw call, including coloured trim.
export function figurine(c: ReturnType<typeof costume>, close: boolean, quality:Quality='normal') {
  const root = new T.Group();
  const joint = (parent: T.Group, ...at: XYZ) => {
    const g = new T.Group();
    parent.add(g);
    g.position.set(...at);
    return g;
  };
  const torso = joint(root,0,2.15,0), head = joint(torso,0,1.93,0);
  const tail = joint(root,0,2.18,-.32), hand = joint(torso,1.05,.72,.22);
  const eyes = joint(head,0,.62,.64), magic = joint(hand,.15,.92,.02);
  const scarf = joint(torso,-.24,1.79,-.24);
  const segments = close ? profiles[quality].portrait : profiles[quality].segments;
  const fabric = new T.MeshStandardMaterial({vertexColors:true, roughness:.62, metalness:.11});
  const shine = new T.MeshBasicMaterial({vertexColors:true});
  let parts: T.BufferGeometry[] = [];
  function paint(g:T.BufferGeometry, color:string, at:XYZ) {
    g.translate(...at);
    const col = new T.Color(color);
    const values = new Float32Array(g.attributes['position']!.count * 3);
    for(let i=0;i<values.length;i+=3) col.toArray(values,i);
    g.setAttribute('color',new T.BufferAttribute(values,3));
    parts.push(g);
  }
  function flush(parent:T.Group, luminous=false) {
    const geometry = mergeGeometries(parts);
    for(const part of parts) part.dispose();
    parts = [];
    parent.add(new T.Mesh(geometry, luminous ? shine : fabric));
  }
  function oval(a:XYZ, r:XYZ, color:string, tilt=0) {
    paint(new T.SphereGeometry(1,segments,Math.ceil(segments*.7)).scale(...r).rotateZ(tilt),color,a);
  }
  function rod(a:XYZ,b:XYZ,r:number,end:number,color:string) {
    const start = new T.Vector3(...a), dir = new T.Vector3(...b).sub(start);
    const g = new T.CylinderGeometry(end,r,dir.length(),segments);
    const middle = start.addScaledVector(dir,.5);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,dir.normalize()));
    paint(g,color,middle.toArray());
  }
  function arc(points:XYZ[],radius:number,color:string) {
    const curve = new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
    paint(new T.TubeGeometry(curve, close ? 24 : 9,radius,close ? 9 : 5),color,[0,0,0]);
  }
  function ring(y:number,r:number,w:number,col:string,depth=1) {
    paint(new T.TorusGeometry(r,w,close?8:4,close?48:16).rotateX(Math.PI/2).scale(1,1,depth),col,[0,y,0]);
  }
  // Curved striped tail and windblown scarf.
  arc([[0,0,0],[-.67,-.45,-.08],[-1.37,-.37,.04],[-1.52,.26,.23],[-1.26,.53,.24]],.143,c.patch);
  oval([-1.27,.53,.24],[.22,.17,.17],c.fur,.42);
  for (const h of [-.12,.09,.28]) oval([-1.52,h,.16+h*.29],[.162,.065,.17],c.fur);
  flush(tail);
  arc([[0,0,0],[-.49,.12,-.15],[-1.02,-.06,-.13],[-1.43,.18,-.08]],.098,c.color);
  rod([-.41,.07,-.06],[-1.27,-.54,-.1],.145,.02,c.color);
  flush(scarf);

  // Weight on the straighter leg. Fitted doublet, riding leggings, split-toe boots.
  for (const s of [-1,1]) {
    const hip:XYZ=[s*.277,2.07,-.025], knee:XYZ=[s*.43,1.18,s===1?.26:.015];
    const ankle:XYZ=[s*.55,.27,s===1?.07:-.16];
    oval(hip,[.343,.395,.374],suit);
    rod(hip,knee,.315,.182,suit);
    oval([s*.324,1.805,.005+knee[2]*.285],[.294,.416,.298],suit,s*.15);
    rod([s*.397,1.40,knee[2]*.75],[s*.411,1.32,knee[2]*.84],.248,.227,c.color);
    oval(knee,[.19,.205,.2],ink);
    rod(knee,ankle,.2,.142,ink);
    oval([s*.48,.85,knee[2]-.095],[.203,.35,.212],suit,s*.13);
    rod([s*.44,1.07,knee[2]-.02],[s*.45,1,knee[2]-.04],.231,.229,gold);
    oval(ankle,[.177,.23,.18],ink);
    oval([ankle[0],.156,ankle[2]+.106],[.22,.167,.36],ink);
    oval([ankle[0],.082,ankle[2]+.106],[.232,.077,.37],c.color);
    arc([[s*.535,.33,ankle[2]+.15],[s*.5,.7,ankle[2]+.28],[s*.45,1.04,knee[2]+.18]],.024,c.color);
  }
  flush(root);
  // Tailored silhouette, shaped with a continuous lathed seam.
  const profile = [[.05,.01],[.45,.02],[.563,.1],[.47,.32],[.382,.55],[.422,.78],[.552,1.1],[.596,1.35],[.52,1.53],[.245,1.72],[.22,1.99]];
  paint(new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),segments).scale(1,1,.74),ink,[0,0,0]);
  for(const s of [-1,1]){
    oval([s*.232,1.2,.242],[.328,.332,.286],suit,s*.12);
    oval([s*.618,1.4,0],[.233,.243,.255],c.patch);
    oval([s*.62,1.515,0],[.26,.158,.27],c.color);
    arc([[s*.34,1.63,.146],[s*.27,1.47,.422],[s*.125,1.21,.517],[-s*.045,.94,.36],[-s*.31,.57,.19]],.058,c.color);
    arc([[s*.37,1.61,.183],[s*.31,1.44,.45],[s*.165,1.18,.534]],.019,gold);
    rod([s*.61,1.4,0],[s*.92,.72,0],.185,.142,c.fur);
    rod([s*.7,1.24,0],[s*.8,1.055,0],.193,.177,ink);
    oval([s*.92,.72,0],[.154,.15,.152],ink);
  }
  rod([-.92,.72,0],[-.57,.32,.38],.17,.125,ink);
  oval([-.53,.33,.38],[.165,.17,.135],c.fur);
  rod([.92,.72,0],[1.11,.77,.26],.17,.16,ink);
  for(const h of [.31,.53]) ring(h,.454,.044,gold,.8);
  rod([0,.31,0],[0,.53,0],.48,.454,c.color);
  oval([0,.42,.425],[.154,.154,.056],gold);
  oval([0,.42,.479],[.1,.1,.039],c.light);
  for(const s of [-1,1]) rod([s*.42,.37,-.18],[s*.72,-.45,-.33],.175,.025,c.color);
  ring(1.78,.33,.153,c.color);
  ring(1.69,.34,.075,c.patch);
  oval([0,1.68,.443],[.071,.13,.072],gold);
  flush(torso);
  rod([0,0,0],[.21,.31,.04],.165,.134,ink);
  rod([.1,.16,.02],[.17,.27,.04],.18,.167,c.color);
  oval([.19,.36,.05],[.225,.121,.19],c.fur);
  for(let i=0;i<3;i++) oval([.335,.396,.19-i*.136],[.108,.093,.076],snow);
  flush(hand);
  // Feline face, tufted ears, contrasting muzzle and enamel forehead plate.
  oval([0,.68,0],[.84,.745,.716],c.fur);
  for(const s of [-1,1]) {
    rod([s*.525,1.145,0],[s*.81,1.76,-.04],.314,.027,c.patch);
    rod([s*.565,1.205,.17],[s*.764,1.63,.047],.18,.008,'#ff9f99');
    oval([s*.44,.432,.14],[.42,.315,.453],c.fur);
    for(let i=0;i<3;i++) rod([s*.648,.51-i*.085,.23],[s*(.988-.068*i),.58-i*.194,.27],.156,.008,i===0?c.patch:c.fur);
    if(c.variant%3!==1 || s<0) oval([s*.32,.638,.493],[.348,.255,.147],c.patch,s*.25);
    oval([s*.14,.365,.627],[.205,.145,.118],snow);
    arc([[0,.36,.757],[s*.089,.306,.752],[s*.169,.34,.737]],.014,ink);
    oval([s*.806,.233,.24],[.065,.13,.062],gold);
    if(close) for(let i=0;i<3;i++) {
      rod([s*.254,.36-i*.045,.716],[s*.827,.427-i*.126,.659],.01,.002,snow);
      rod([s*.21,1.19,.44],[s*(.51+i*.101),.93-i*.092,.56-i*.098],.105,.005,c.patch);
    }
  }
  oval([0,.436,.755],[.083,.057,.056],ink);
  rod([0,.922,0],[0,1.158,0],.819,.746,c.color);
  ring(.93,.812,.023,gold);
  oval([0,1.038,.781],[.256,.152,.079],gold);
  oval([0,1.04,.816],[.229,.128,.07],ink);
  flush(head);
  if(close) {
    const badge = document.createElement('canvas');
    badge.width=256; badge.height=128;
    const ctx=badge.getContext('2d')!;
    ctx.font='900 102px system-ui'; ctx.fillStyle=gold; ctx.textAlign='center';
    ctx.fillText(c.mark,128,101,215);
    const map = new T.CanvasTexture(badge);
    map.colorSpace=T.SRGBColorSpace;
    const emblem = new T.Mesh(new T.PlaneGeometry(.377,.188), new T.MeshBasicMaterial({map,transparent:true}));
    emblem.position.set(0,1.04,.895);
    head.add(emblem);
    // Short tapered guard hairs, deterministic so the coat stays still during turns.
    const hairs:number[]=[];
    const hairCount = quality==='ultra'?9000:quality==='eco'?1200:5800;
    for(let i=0;i<hairCount;i++){
      const y=i*2/hairCount-1, angle=i*2.39996323, r=Math.sqrt(1-y*y);
      const x=r*Math.cos(angle), z=r*Math.sin(angle);
      if(z>.57 && Math.abs(x)<.63 || y>.31 && y<.68) continue;
      const a=x*.839,b=.68+y*.744,d=z*.716;
      hairs.push(a-.009,b,d,a+.009,b+.015,d,a+x*.031,b+y*.036-.035,d+z*.028);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(hairs,3));
    geo.computeVertexNormals();
    head.add(new T.Mesh(geo,new T.MeshLambertMaterial({color:c.fur,side:T.DoubleSide})));
  }
  for(const s of [-1,1]){
    oval([s*.328,0,0],[.234,.145,.065],ink,s*.31);
    oval([s*.32,-.008,.042],[.206,.113,.05],'#fff5dd',s*.31);
    oval([s*.31,0,.082],[.102,.114,.034],c.eye,s*.18);
    oval([s*.305,.003,.11],[.042,.097,.019],ink);
    oval([s*.33,.054,.126],[.028,.027,.009],'white');
    arc([[s*.119,-.02,.077],[s*.311,.113,.084],[s*.584,.144,-.02]],.027,ink);
  }
  flush(eyes,true);

  // Wrap summons: grill marks, folded paper, salad and a rotating energy orbit.
  rod([0,-.29,0],[0,.236,0],.116,.177,'#ffd189');
  rod([0,-.251,0],[0,-.037,0],.135,.164,c.color);
  for(let i=0;i<8;i++) oval([.119*Math.cos(i*2.4),.247+i%2*.05,.119*Math.sin(i*2.4)],[.088,.086,.089],
    ['#96df47','#ff452a','#b85c34','#eeffa5'][i%4]!);
  for(let i=0;i<3;i++) oval([0,.04+i*.066,.163],[.109,.011,.018],'#8f4525',.28);
  flush(magic);
  const spell=joint(magic,0,0,0);
  ring(0,.386,.017,c.light);
  for(let i=0;i<9;i++) oval([.392*Math.sin(2.4*i),Math.sin(i)*.233,.392*Math.cos(2.4*i)],[.034,.043,.034],i%2?c.light:'white');
  flush(spell,true);
  const halo=joint(root,0,.055,0);
  ring(0,.88,.023,c.color,.79);
  for(let i=0;i<12;i++) oval([.87*Math.cos(i*Math.PI/6),0,.69*Math.sin(i*Math.PI/6)],[.041,.032,.04],gold);
  flush(halo,true);
  // A single merged orbit of sparks. Its radius follows the camera continuously.
  const orbit=joint(root,0,1.44,0);
  const count=quality==='eco'?8:quality==='ultra'?28:16;
  for(let i=0;i<count;i++) {
    const angle=i*2.4, x=1.36*Math.sin(angle), z=1.12*Math.cos(angle), y=2.56*i/count-1.1;
    paint(new T.OctahedronGeometry(.068).scale(.73,1.9,.73),i%2?c.light:c.color,[x,y,z]);
  }
  flush(orbit,true);
  const glow = close ? new T.PointLight(c.light) : null;
  if(glow) magic.add(glow);
  const aura = new T.Mesh(new T.PlaneGeometry(1.38,1.38), new T.ShaderMaterial({
    uniforms:{ hue:{value:new T.Color(c.light)} },
    transparent:true, depthWrite:false, blending:T.AdditiveBlending,
    vertexShader:`varying vec2 v;
      void main(){
        v=uv-.5;
        vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);
        p.xy+=position.xy*length(modelMatrix[0].xyz);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`varying vec2 v; uniform vec3 hue;
      void main(){
        float r=length(v);
        float glow=exp(-14.*r*r)*.53+exp(-110.*abs(r-.22))*.7;
        gl_FragColor=vec4(hue,glow*(1.-smoothstep(.38,.5,r)));
      }`
  }));
  magic.add(aura);
  return {
    root,
    pose(time:number, yaw:number, cast:number, muted=false, strength=1, near=0) {
      fabric.color.setScalar(muted ? .16 : 1);
      shine.color.copy(fabric.color);
      aura.visible=spell.visible=halo.visible=!muted && strength>0;
      orbit.visible=!muted && strength*near>.02;
      const t=time+c.variant*1.573, idle=Math.sin(t*2.32);
      orbit.rotation.y=t*1.65;
      orbit.position.y=1.68+idle*.32+cast*.63;
      const radius=.7+near*.32+cast*.13;
      orbit.scale.set(radius,near*strength*radius,radius);
      halo.scale.setScalar(.85+.35*near*strength+.15*cast);
      root.rotation.y=yaw;
      torso.rotation.z=.035*idle-.043;
      torso.position.y=2.15+idle*.028;
      head.rotation.y=.18*Math.sin(t*1.5);
      head.rotation.z=.072*Math.cos(t*1.92)+.1*cast;
      eyes.scale.y=1-.965*Math.pow(Math.max(0,Math.cos(t*1.64)),176);
      tail.rotation.z=.22*Math.sin(t*2.41);
      tail.rotation.y=.25*Math.sin(t*2);
      scarf.rotation.z=idle*.13;
      hand.rotation.z=.14*Math.sin(t*2.5)+cast*.21;
      magic.rotation.y=t*2;
      magic.rotation.z=.28+Math.sin(t*2)*.11;
      const pulse = Math.pow((Math.sin(t*1.77)+1)/2,4);
      magic.position.y=.99+.092*idle+cast*.36+pulse*(c.skill===0?.5:.19);
      if(c.skill===1) magic.rotation.x=Math.PI*2*pulse;
      if(c.skill===2) magic.position.z=.04+.56*pulse;
      magic.scale.setScalar((1+cast*.42)*(c.skill===3?1-.79*pulse:1));
      spell.rotation.set(.49+idle*.56,t*2,t*1.9);
      spell.scale.setScalar((.65+.53*strength)*(1+.17*idle+cast*.53));
      aura.quaternion.copy(magic.quaternion).invert();
      aura.scale.setScalar((.55+.55*strength)*(1+.06*cast+(!close?near*.56:0)));
      if(glow) {
        glow.distance=2.8*root.scale.x;
        glow.intensity=strength*(.52+cast*1.35)*root.scale.x**2;
      }
      halo.rotation.y=t*.38;
    },
    destroy() {
      root.traverse(o=>{
        if(o instanceof T.Mesh) {
          o.geometry.dispose();
          o.material.map?.dispose();
          o.material.dispose();
        }
      });
      root.removeFromParent();
    },
  };
}
