import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { toastedWrap } from './lavash';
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
  const torso = joint(root,0,2.15,0), head = joint(torso,0,1.24,0);
  const hand = joint(torso,1.35,.08,.32);
  const eyes = joint(head,0,.11,1.02), magic = joint(hand,.18,1.32,.02);
  const scarf = joint(torso,-.78,.65,-.27);
  const segments = close ? profiles[quality].portrait : profiles[quality].segments;
  const fabric = new T.MeshStandardMaterial({vertexColors:true, roughness:.62, metalness:.11});
  const shine = new T.MeshBasicMaterial({vertexColors:true});
  let parts: T.BufferGeometry[] = [];
  function paint(g:T.BufferGeometry, color:string, at:XYZ) {
    // Polyhedra have no index. All pieces in a merged draw need the same layout.
    if(!g.index) g.setIndex(Array.from({length:g.getAttribute('position').count},(_,i)=>i));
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
  // A tapered wrap with a crimped rim. All food and fabric coordinates are relative to the obi.
  scarf.position.set(-.78,.65,-.27);
  const toast='#e2913c', brass='#bd6828';
  const zombie=c.tier==='zombie', elite=c.tier==='elite', closed=c.tier==='closed';
  const cloth=['#282141','#172f43','#3e1c36','#1a3533'][c.skill]!;
  // Split-toe boots in a low stance.
  for(const s of [-1,1]) {
    const z=s*.145;
    rod([s*.38,1.34,0],[s*.72,.58,z],.268,.227,ink);
    oval([s*.63,.766,z],[.294,.246,.274],cloth);
    rod([s*.70,.65,z],[s*.795,.32,z],.233,.209,suit);
    for(const h of [.42,.565]) rod([s*.757,h,z],[s*.744,h+.073,z],.251,.258,h>.5?gold:c.color);
    oval([s*.81,.246,z+.115],[.397,.247,.483],ink,s*.04);
    oval([s*.81,.106,z+.131],[.41,.097,.493],brass);
    if(close) arc([[s*.535,.29,z+.375],[s*.79,.391,z+.37],[s*1.1,.29,z+.38]],.035,c.color);
  }
  flush(root);

  // Swept, forked ends of the scarf.
  arc([[.04,0,0],[-.46,.11,-.22],[-.93,.59,-.15],[-1.25,.48,-.11]],.132,c.color);
  rod([-.98,.57,-.15],[-1.52,.31,-.02],.156,.01,c.color);
  rod([-.13,.01,0],[-1.31,-.31,-.11],.176,.008,c.color);
  arc([[-.29,.14,-.09],[-.58,.3,-.067],[-.9,.64,-.02],[-1.23,.53,.013]],.024,gold);
  flush(scarf);

  // Deep indigo paper gi with crossed lapels and an enamel belt clasp.
  rod([0,-1.16,0],[0,.85,0],.692,1.015,zombie?'#818d68':c.maxed?'#421937':elite?cloth:'#fff5df');
  if(zombie) {
    for(let i=0;i<7;i++){
      const x=(i-3)*.19;
      rod([x,-.83,.61-x*x*.58],[x+.07,-1.2-.22*Math.sin(i*4),.65-x*x*.58],.14,.01,i%2?'#748253':'#a1ad8e');
    }
    paint(new T.BoxGeometry(.46,.32,.08).rotateZ(.36),'#543e38',[-.4,-.7,.69]);
    for(let i=0;i<3;i++) oval([-.53+i*.12,-.7+i*.04,.746],[.023,.102,.02],snow,-.32);
  }
  if(close && c.warrior && !zombie) for(const s of [-1,1]){
    oval([s*1.12,.38,.22],[.549,.445,.53],cloth);
    for(let j=0;j<3;j++){
      oval([s*(1.2-j*.04),.24+j*.167,.34],[.514,.17,.492],j===1?c.color:ink,s*.18);
      oval([s*1.37,.27+j*.167,.81],[.057,.057,.046],gold);
    }
  }
  if(close && elite) for(const s of [-1,1]){
    for(let i=0;i<(c.maxed?3:2);i++){
      const x=s*(1.16-.07*i), y=.34+.2*i;
      oval([x,y,.23],[.59,.215,.49],gold,s*.21);
      oval([x,y+.063,.24],[.58,.213,.49],i%2?cloth:c.color,s*.21);
    }
    if(c.maxed) for(let i=0;i<3;i++){
      const a:XYZ=[s*.85,.18+i*.28,-.54], b:XYZ=[s*(2.04-i*.16),.68+i*.66,-.48];
      rod(a,b,.32,.016,gold);
      rod([a[0],a[1],-.385],[b[0]*.95,b[1]-.08,-.415],.205,.01,c.color);
    }
  }
  ring(-1.055,.711,.062,toast);
  ring(-.92,.733,.027,gold);
  for(const s of [-1,1]){
    arc([[s*.88,.675,.266],[s*.56,.389,.756],[0,-.015,.904],[-s*.49,-.405,.72]],.113,ink);
    arc([[s*.87,.692,.346],[s*.51,.407,.876],[0,.028,1.005],[-s*.43,-.349,.826]],.034,c.color);
    if(close) for(let i=0;i<4;i++){
      const a=s*(1.14+i*.53);
      const tile = new T.BoxGeometry(.165,.165,.036).rotateZ(Math.PI/4).rotateY(a);
      paint(tile,i%2?gold:c.color,[.789*Math.sin(a),-.661,.789*Math.cos(a)]);
    }
  }
  rod([0,-.568,0],[0,-.224,0],.832,.892,c.color);
  ring(-.56,.83,.035,gold);
  ring(-.23,.88,.036,gold);
  oval([0,-.396,.87],[.345,.345,.095],c.color);
  oval([0,-.396,.925],[.303,.303,.069],gold);
  oval([0,-.396,.972],[.269,.269,.065],ink);
  paint(new T.OctahedronGeometry(.164).scale(.72,1,.42),c.light,[0,-.39,1.04]);
  // Sleeves, bracers and a fist held ready at the hip.
  for(const s of [-1,1]){
    oval([s*.945,.385,.06],[.323,.379,.365],suit);
    rod([s*.99,.394,.073],[s*1.341,.084,.32],.281,.219,ink);
    oval([s*1.341,.084,.32],[.24,.24,.24],ink);
    rod([s*1.08,.345,.108],[s*1.154,.253,.163],.294,.284,c.color);
  }
  rod([-1.34,.081,.32],[-1.202,.366,.862],.214,.249,cloth);
  oval([-1.21,.337,.807],[.259,.246,.157],gold);
  oval([-1.153,.556,1.013],[.336,.318,.274],ink);
  for(let i=0;i<3;i++) oval([-1.38+.173*i,.635,1.189],[.109,.153,.105],suit);
  oval([-.932,.488,1.174],[.131,.182,.11],suit,-.7);
  flush(torso);
  rod([0,0,0],[.193,.352,.18],.218,.182,cloth);
  rod([.114,.203,.1],[.161,.302,.151],.232,.226,gold);
  oval([.217,.422,.23],[.341,.153,.288],ink);
  for(let i=0;i<4;i++) oval([.398,.5,.426-i*.135],[.167,.097,.082],suit,.37);
  oval([-.022,.532,.324],[.104,.171,.118],cloth,.53);
  flush(hand);

  const lavash=toastedWrap(segments,close);
  head.add(lavash);
  const rim:XYZ[]=[];
  for(let i=0;i<=32;i++){
    const a=i*Math.PI/16;
    rim.push([Math.sin(a)*1.067,1.1+.042*Math.sin(a*6)-.124*Math.cos(a),Math.cos(a)*1.067]);
  }
  arc(rim,.052,'#ffdf99');
  oval([0,1.078,0],[1.04,.24,1.04],'#934520');
  const fries=c.maxed?14:elite?10:zombie?2:7;
  for(let i=0;i<fries;i++){
    const a=i*2.4+c.variant*.45, len=.74+.42*Math.cos(i*7.8);
    const fry=new RoundedBoxGeometry(.17,len*(c.maxed?1.34:zombie?.61:1),.184,1,.03);
    fry.rotateZ(.12+.41*Math.sin(i*4)).rotateY(a);
    paint(fry,i%2?'#ffbf40':'#ffdb6b',[.631*Math.sin(a),1.255+.21*Math.sin(a*2),.625*Math.cos(a)]);
  }
  // Carved meat, browned edges, tomato, pickles and a drizzle of sauce.
  for(let i=0;i<(zombie?5:close?38:17);i++){
    const a=i*2.4+c.variant, r=.862*Math.sqrt((i+.6)/(close?38:17));
    const piece=new T.IcosahedronGeometry(.236,close?1:0);
    const p=piece.getAttribute('position');
    for(let j=0;j<p.count;j++){
      const x=p.getX(j),y=p.getY(j),z=p.getZ(j);
      const char=Math.cos(15*x+17*y+i)*.024;
      p.setXYZ(j,x*1.37+char,.68*y+char,z*.77);
    }
    piece.computeVertexNormals();
    piece.rotateX(a*.82).rotateY(a).rotateZ(.44*Math.sin(i));
    paint(piece,['#bc581e','#ed8a36','#873814','#ffc168','#a74317'][i%5]!,
      [r*Math.sin(a),1.51-r*.27-.127*Math.cos(a),r*Math.cos(a)]);
    if(close){
      const colors=piece.getAttribute('color');
      for(let j=0;j<p.count;j++){
        const k=.75+.24*Math.sin(p.getX(j)*44+p.getY(j)*28)+.23*Math.cos(j*1.7);
        colors.setXYZ(j,colors.getX(j)*k,colors.getY(j)*k,colors.getZ(j)*k);
      }
    }
  }
  for(let i=0;i<(zombie?2:8);i++){
    const a=i*Math.PI/4+.25;
    paint(new T.SphereGeometry(1,9,6).scale(.22,.157,.115).rotateY(a),i%3?'#91bc33':'#ef3521',
      [.9*Math.sin(a),1.19-.131*Math.cos(a),.9*Math.cos(a)]);
  }
  for(const s of [-1,1]) {
    paint(new T.TorusGeometry(.204,.031,5,16).rotateX(.6).rotateY(s*.57), '#dc82ca',[s*.496,1.406,.316]);
  }
  if(!zombie) arc([[-.65,1.47,.34],[-.46,1.65,-.05],[-.155,1.672,.23],[.209,1.61,-.08],[.482,1.47,.199]],.046,snow);
  // Silhouette follows the branch even when the atlas replaces a live rig.
  if(zombie){
    arc([[-1,.72,.32],[-.5,.62,1],[.38,.41,1.072],[1.04,.24,.44]],.125,'#d2c3a3');
    for(let i=0;i<3;i++) rod([-.9,.48,.61],[-1.38+i*.17,-.16-i*.19,.65],.112,.012,'#c6b493');
  } else if(c.maxed){
    ring(.84,1.11,.122,gold);
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5;
      const tip:XYZ=[1.46*Math.sin(a),i%2?1.25:1.63,1.46*Math.cos(a)];
      rod([1.09*Math.sin(a),.84,1.09*Math.cos(a)],tip,.29,.032,gold);
      oval(tip,[.089,.1,.089],c.light);
    }
    paint(new T.OctahedronGeometry(.2).scale(.8,1.32,.47),'#e72a54',[0,1.12,1.41]);
  } else if(!close && elite){
    ring(.83,1.105,.138,gold);
    for(const s of [-1,1]) rod([s*.72,.83,.84],[s*1.19,1.44,.77],.24,.018,gold);
  } else if(close && c.skill===0){
    // Woven open-top travelling hat.
    rod([0,.77,0],[0,1.1,0],1.72,1.06,'#d69a45');
    ring(.77,1.68,.063,cloth);
    ring(.96,1.35,.043,gold);
  } else if(close && c.skill===1){
    for(const s of [-1,1]){
      rod([s*.88,.59,.18],[s*1.44,1.62,.15],.47,.02,cloth);
      rod([s*.96,.71,.53],[s*1.36,1.48,.24],.25,.01,c.color);
    }
  } else if(close && c.skill===2){
    for(const s of [-1,1]){
      oval([s*1.05,.19,.03],[.32,.53,.54],gold);
      oval([s*1.16,.19,.03],[.31,.46,.47],cloth);
      for(let i=0;i<3;i++) rod([s*1.15,.28,.1],[s*(1.92-i*.19),.44+.39*i,.05],.206,.01,i===1?gold:c.color);
    }
  }
  if(close && elite && !c.maxed) for(const s of [-1,1]){
    arc([[s*.33,.58,1.03],[s*.91,.73,.96],[s*1.39,1.18,.69]],.108,gold);
    rod([s*1.39,1.18,.69],[s*1.58,1.76,.58],.11,.005,gold);
  }
  // Mask with raised piping, silk forehead ribbon and clan crest.
  rod([0,-.52,0],[0,.33,0],1.025,1.078,ink);
  ring(-.574,.98,.109,c.color);
  ring(-.652,.994,.037,gold);
  ring(-.355,1.016,.061,suit);
  rod([0,.396,0],[0,.702,0],1.083,1.101,c.color);
  ring(.423,1.084,.026,gold);
  oval([0,.568,1.076],[.428,.245,.082],gold);
  oval([0,.568,1.104],[.38,.202,.083],ink);
  for(const s of [-1,1]) {
    oval([s*.322,.566,1.161],[.031,.031,.031],gold);
    for(let i=0;i<2;i++) {
      const a=s*(.735+.14*i);
      paint(new T.BoxGeometry(.047,.157,.038).rotateZ(-s*.52).rotateY(a),c.color,
        [1.038*Math.sin(a),-.193,1.038*Math.cos(a)]);
    }
  }
  if(!zombie && !closed && !c.warrior){
    const side=c.skill===1?-1:1;
    for(const s of [-1,1]){
      oval([side*1.04+s*.237,.765,.73],[.34,.235,.16],c.color,s*.53);
      arc([[side*1.09,.71,.66],[side*(1.27+s*.1),.32,.58],[side*(1.53+s*.17),.08+s*.13,.42]],.084,s===1?c.color:'#ff809f');
    }
    oval([side*1.04,.77,.86],[.173,.173,.105],gold);
    oval([side*1.04,.77,.94],[.126,.126,.079],'#ff4882');
  } else if(c.warrior && !zombie){
    for(let i=0;i<3;i++) paint(new T.BoxGeometry(.458-.064*i,.057,.055).rotateZ(-.08),brass,[0,-.18-i*.102,1.042]);
  }
  flush(head);
  if(close){
    const badge=document.createElement('canvas');
    badge.width=256; badge.height=128;
    const ctx=badge.getContext('2d')!;
    ctx.font='900 110px system-ui'; ctx.fillStyle=gold; ctx.textAlign='center';
    ctx.fillText(c.mark,128,101,224);
    const map=new T.CanvasTexture(badge);
    map.colorSpace=T.SRGBColorSpace;
    const emblem=new T.Mesh(new T.PlaneGeometry(.53,.265),new T.MeshBasicMaterial({map,transparent:true}));
    emblem.position.set(0,.57,1.195);
    head.add(emblem);
  }
  for(const s of [-1,1]) {
    const tilt=s*(zombie?-.24:c.tier==='new'?.03:elite?.37:c.skill===1?.04:.19);
    if(closed || (zombie && s===-1)){
      for(const t of [-1,1]) oval([s*.43,.013,.054],[.195,.052,.063],zombie?'#bafa4b':'#eee6d1',t*.78);
      continue;
    }
    if((!close || !c.warrior) && !zombie) {
      oval([s*.55,-.169,.088],[.128,.042,.022],'#ff8ba7',s*.15);
      oval([s*.44,.046,-.033],[.312,.241,.138],snow,tilt);
      oval([s*.421,.047,.083],[.182,.219,.063],c.eye);
      oval([s*.41,.055,.131],[.121,.168,.036],ink);
      oval([s*.46,.126,.165],[.059,.063,.023],'white');
      oval([s*.367,-.019,.17],[.028,.027,.017],'white');
      arc([[s*.16,.17,.093],[s*.458,.269,.102],[s*.852,.275,-.071]],.042,ink);
      continue;
    }
    oval([s*.452,.015,-.039],[.384,elite?.128:.155,.142],c.maxed?'#ffde68':snow,tilt);
    oval([s*.386,.005,.082],[.158,.182,.062],zombie?'#aaff22':elite?gold:c.eye,tilt);
    oval([s*.37,.016,.132],[.083,.143,.033],ink,tilt);
    oval([s*.4,.083,.16],[.042,.047,.023],'white');
    arc([[s*.094,.116-tilt*s*.37,.145],[s*.431,.186,.148],[s*.852,.167+tilt*s*.4,-.074]],.049,'#0b0b1a');
  }
  flush(eyes,true);
  const swarm=joint(head,0,1.53,0);
  if(zombie) {
    for(const s of [-1,1]){
      oval([s*1.16,.07*s,0],[.073,.066,.104],ink);
      for(const wing of [-1,1]) oval([s*1.16+wing*.068,.07*s+.081,0],[.071,.094,.034],'#daffc3',-wing*.58);
    }
    flush(swarm);
  }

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
      fabric.color.setScalar(muted ? .16 : closed ? .39 : 1);
      shine.color.copy(fabric.color);
      lavash.material.color.copy(fabric.color);
      aura.visible=spell.visible=halo.visible=!muted && strength>0 && (!closed || cast>0);
      orbit.visible=!muted && strength*near>.02 && (!closed || cast>0);
      const t=time+c.variant*1.573, idle=Math.sin(t*2.32);
      scarf.visible=close;
      magic.visible=close;
      if(!close) {
        torso.scale.x=zombie?.88:elite?1.09:1;
        hand.position.x=1.1;
      }
      if(zombie) {
        swarm.rotation.y=t*3;
        swarm.position.y=1.49+.14*Math.sin(t*8);
      }
      orbit.rotation.y=t*1.65;
      orbit.position.y=1.68+idle*.32+cast*.63;
      const radius=.7+near*.32+cast*.13;
      orbit.scale.set(radius,near*strength*radius,radius);
      halo.scale.setScalar(.85+.35*near*strength+.15*cast);
      root.rotation.y=yaw;
      torso.rotation.z=zombie?.1*idle-.155:elite?.02*idle:.035*idle-.043;
      if(zombie) {
        torso.scale.y=.87;
        torso.position.y=1.99+idle*.066;
        hand.rotation.x=.88+.11*idle;
      }
      else torso.position.y=2.15+idle*(elite?.059:.028);
      head.rotation.y=.115*Math.sin(t*1.5);
      head.rotation.z=.035*Math.cos(t*1.92)+.06*cast;
      eyes.scale.y=1-.965*Math.pow(Math.max(0,Math.cos(t*1.64)),176);
      scarf.rotation.z=idle*.13;
      hand.rotation.z=.14*Math.sin(t*2.5)+cast*.21;
      magic.rotation.y=t*2;
      magic.rotation.z=zombie?.24*idle:.28+Math.sin(t*2)*.11;
      const pulse = Math.pow((Math.sin(t*1.77)+1)/2,4);
      magic.position.y=1.32+.092*idle+cast*.36+pulse*(c.skill===0?.5:.19);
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
