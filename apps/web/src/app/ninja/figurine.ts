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
  const body = joint(root,0,0,0);
  const torso = joint(body,0,2.15,0), head = joint(torso,0,1.24,0);
  const hand = joint(torso,1.35,.08,.32);
  const eyes = joint(head,0,.068,1.02), magic = joint(hand,.18,1.32,.02);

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
  const brass='#bd6828';
  const zombie=c.tier==='zombie', elite=c.tier==='elite', closed=c.tier==='closed';
  const cloth=['#282141','#172f43','#3e1c36','#1a3533'][c.skill]!;
  const sailor=c.skill===0, ribbon=c.skill===1, ninja=c.skill===2;
  // Keep the same proportions in the map atlas and portrait. The torso pivots
  // at the belt so even the collapsed wrap still connects with its boots.
  const width=zombie?.79:c.lean?.78:elite?1.11:1;
  const height=zombie?.64:c.lean?.81:elite?1.025:1;
  const build=sailor?1:ribbon?1.11:ninja?.91:1.08;
  torso.scale.set(width*build,height*(ribbon?.91:ninja?1.015:1),width);
  head.scale.setScalar(ribbon?1.075:sailor?.965:1);
  // Split-toe boots in a low stance.
  for(const s of [-1,1]) {
    const z=s*.145;
    if(zombie){
      oval([s*.53,.399,z],[.238,.343,.214],'#6a6259',s*.4);
      oval([s*.64,.197,z+.135],[.411,.201,.39],s===1?'#8c7958':'#443d40',s*.08);
      oval([s*.67,.094,z+.15],[.427,.085,.41],'#342932');
      arc([[s*.49,.185,z+.5],[s*.66,.132,z+.53],[s*.91,.168,z+.45]],.029,snow);
      continue;
    }
    rod([s*.38,1.34,0],[s*.72,.58,z],.268,.227,ink);
    oval([s*.63,.766,z],[.294,.246,.274],cloth);
    rod([s*.70,.65,z],[s*.795,.32,z],.233,.209,suit);
    for(const h of [.42,.565]) rod([s*.757,h,z],[s*.744,h+.073,z],.251,.258,h>.5?gold:c.color);
    oval([s*.81,.246,z+.115],[.397,.247,.483],ink,s*.04);
    oval([s*.81,.106,z+.131],[.41,.097,.493],brass);
    if(close) arc([[s*.535,.29,z+.375],[s*.79,.391,z+.37],[s*1.1,.29,z+.38]],.035,c.color);
  }
  flush(body);

  // Folded pastel paper, with a clan-coloured sash and a blossom seal.
  const accent=zombie?'#92b563':c.color;
  const paper=zombie?'#acb98c':c.maxed?'#ffe4a6':['#c4eaff','#ffcede','#d7cdfc','#baf1db'][c.skill]!;
  // End the paper inside the collar, below the exposed tortilla.
  if(zombie){
    // Crumpled paper bag with an uneven hem and a hand-stitched repair.
    const bag=new T.CylinderGeometry(.89,.72,1.78,close?32:14,6);
    const p=bag.getAttribute('position');
    for(let i=0;i<p.count;i++){
      const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
      const a=Math.atan2(z,x);
      const r=1+.135*Math.sin(5*a+3*y)+.06*Math.cos(11*a-y*5);
      p.setXYZ(i,x*r+.17*y,y+.13*Math.cos(a*5),z*r);
    }
    bag.computeVertexNormals();
    paint(bag,'#977350',[0,-.37,0]);
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4;
      rod([.69*Math.sin(a),-1.09,.68*Math.cos(a)],[.88*Math.sin(a)-.2,-1.57-.23*Math.sin(i*4),.88*Math.cos(a)],.23,.018,i%2?'#bc9762':'#a58157');
    }
    arc([[-.84,.14,.57],[-.4,.015,.949],[.38,-.17,.98],[.89,-.28,.38]],.075,'#d2b086');
    paint(new T.BoxGeometry(.76,.55,.075).rotateZ(-.31),'#614345',[-.22,-.57,.953]);
    for(let i=0;i<4;i++) oval([-.49+i*.17,-.49-i*.05,1.001],[.031,.129,.028],snow,-.32);
  } else {
    rod([0,-1.16,0],[0,.64,0],.692,.98,paper);
    ring(-1.055,.711,.062,elite?gold:c.color);
  }
  if(elite){
    // A flared ceremonial cape with folded gold piping, visible behind the legs.
    for(const side of [-1,1]){
      const end=side*(c.maxed?1.84:1.54);
      oval([side*.86,-.55,-.59],[.62,1.32,.22],c.maxed?'#b51d46':'#42348c',side*.51);
      arc([[side*.65,.57,-.39],[side*1.09,-.64,-.423],[end,-1.54,-.33]],.079,gold);
    }
  }
  if(zombie || c.lean) {
    if(c.lean) {
      ring(.34,.938,.087,accent);
      ring(-.68,.806,.053,snow);
      oval([0,-.21,.882],[.286,.286,.048],accent);
      oval([0,-.21,.924],[.179,.179,.028],snow);
    }
  } else if(ninja) {
    for(const s of [-1,1]){
      arc([[s*.88,.675,.266],[s*.56,.389,.756],[0,-.015,.904],[-s*.49,-.405,.72]],.107,snow);
      arc([[s*.87,.692,.346],[s*.51,.407,.876],[0,.028,1.005],[-s*.43,-.349,.826]],.034,accent);
    }
    rod([0,-.568,0],[0,-.224,0],.832,.892,accent);
    ring(-.56,.83,.035,gold);
    ring(-.23,.88,.036,gold);
    oval([0,-.396,.907],[.313,.313,.071],elite?gold:cloth);
  } else if(sailor) {
    for(const s of [-1,1]){
      arc([[s*.91,.553,.214],[s*.55,.319,.774],[0,-.088,.948]],.171,'#253866');
      arc([[s*.934,.59,.368],[s*.56,.37,.927],[0,-.04,1.11]],.033,snow);
      oval([s*.138,-.336,.918],[.095,.315,.085],'#ed4b57',s*.4);
    }
    oval([0,-.097,1.108],[.154,.143,.093],'#ff665b');
    for(let i=0;i<2;i++) ring(-.87+i*.14,.759+i*.023,.032,'#3779ae');
  } else if(ribbon) {
    rod([0,-.37,0],[0,-.092,0],.858,.899,accent);
    for(const s of [-1,1]){
      oval([s*.267,-.213,.954],[.281,.206,.113],accent,s*.35);
      oval([s*.26,-.225,1.056],[.124,.057,.021],'#ffbdd3',s*.32);
      oval([s*.165,-.497,.87],[.113,.248,.064],accent,s*.36);
    }
    oval([0,-.219,1.069],[.132,.144,.091],gold);
    for(let i=0;i<14;i++){
      const a=i*Math.PI/7;
      oval([.729*Math.sin(a),-.894,.729*Math.cos(a)],[.163,.134,.155],snow);
    }
  } else {
    rod([0,-.982,0],[0,.476,0],.747,.98,accent);
    ring(.474,.98,.054,snow);
    for(let j=0;j<3;j++)for(let i=0;i<10;i++){
      const a=(i+.5*(j%2))*Math.PI/5, r=.79+j*.079;
      oval([r*Math.sin(a),-.76+j*.435,r*Math.cos(a)],[.069,.069,.069],snow);
    }
  }
  if(!zombie && !c.lean && (ninja || c.skill===3)){
    for(let i=0;i<5;i++){
      const a=2*Math.PI*i/5;
      oval([.146*Math.sin(a),-.396+.146*Math.cos(a),.983],[.104,.154,.051],snow,-a);
    }
    oval([0,-.396,1.032],[.084,.084,.036],elite?gold:'#ff7193');
  }
  // Sleeves, bracers and a relaxed fist below the cheek.
  for(const s of [-1,1]){
    oval([s*.934,.33,.06],[.242,.246,.27],ninja?cloth:paper);
    rod([s*.99,.394,.073],[s*1.341,.084,.32],.281,.219,ink);
    oval([s*1.341,.084,.32],[.24,.24,.24],ink);
    rod([s*1.08,.345,.108],[s*1.154,.253,.163],.294,.284,c.color);
  }
  rod([-1.34,.081,.32],[-1.202,.146,.862],.214,.249,cloth);
  oval([-1.21,.137,.807],[.259,.246,.157],gold);
  oval([-1.153,.256,1.013],[.336,.318,.274],ink);
  for(let i=0;i<3;i++) oval([-1.38+.173*i,.335,1.189],[.109,.153,.105],suit);
  oval([-.932,.188,1.174],[.131,.182,.11],suit,-.7);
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
  oval([0,zombie?.914:1.078,0],[1.04,zombie?.084:.24,1.04],zombie?'#59412d':'#934520');
  const fries=zombie?0:c.lean?3:c.maxed?14:elite?10:7;
  for(let i=0;i<fries;i++){
    const a=i*2.4+c.variant*.45, len=.74+.42*Math.cos(i*7.8);
    const fry=new RoundedBoxGeometry(.17,len*(c.maxed?1.34:c.lean?.68:1),.184,1,.03);
    fry.rotateZ(.12+.41*Math.sin(i*4)).rotateY(a);
    paint(fry,i%2?'#ffbf40':'#ffdb6b',[.631*Math.sin(a),1.255+.21*Math.sin(a*2),.625*Math.cos(a)]);
  }
  // Carved meat, browned edges, tomato, pickles and a drizzle of sauce.
  const pieces=zombie?0:c.lean?6:close?38:17;
  for(let i=0;i<pieces;i++){
    const a=i*2.4+c.variant, r=.862*Math.sqrt((i+.6)/pieces);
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
      [r*Math.sin(a),(c.lean?1.22:1.51)-r*.27-.127*Math.cos(a),r*Math.cos(a)]);
    if(close){
      const colors=piece.getAttribute('color');
      for(let j=0;j<p.count;j++){
        const k=.75+.24*Math.sin(p.getX(j)*44+p.getY(j)*28)+.23*Math.cos(j*1.7);
        colors.setXYZ(j,colors.getX(j)*k,colors.getY(j)*k,colors.getZ(j)*k);
      }
    }
  }
  for(let i=0;i<(zombie?0:c.lean?3:8);i++){
    const a=i*Math.PI/4+.25;
    paint(new T.SphereGeometry(1,9,6).scale(.22,.157,.115).rotateY(a),i%3?'#91bc33':'#ef3521',
      [.9*Math.sin(a),1.19-.131*Math.cos(a),.9*Math.cos(a)]);
  }
  if(!zombie && !c.lean) for(const s of [-1,1]) {
    paint(new T.TorusGeometry(.204,.031,5,16).rotateX(.6).rotateY(s*.57), '#dc82ca',[s*.496,1.406,.316]);
  }
  if(!zombie && !c.lean) arc([[-.65,1.47,.34],[-.46,1.65,-.05],[-.155,1.672,.23],[.209,1.61,-.08],[.482,1.47,.199]],.046,snow);
  // Silhouette follows the branch even when the atlas replaces a live rig.
  if(zombie){
    // One limp fry and a wilted pickle in an otherwise empty wrap.
    arc([[-.3,.9,.2],[-.36,1.39,.19],[-.65,1.616,.14],[-1.05,1.26,.21]],.127,'#bf822a');
    oval([.42,1.047,-.11],[.35,.119,.23],'#829038',-.26);
    arc([[-1,.72,.32],[-.5,.62,1],[.38,.41,1.072],[1.04,.24,.44]],.125,'#d2c3a3');
    for(let i=0;i<3;i++) rod([-.9,.48,.61],[-1.38+i*.17,-.16-i*.19,.65],.112,.012,'#c6b493');
  } else if(c.maxed){
    ring(.84,1.11,.122,gold);
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5;
      const tip:XYZ=[1.55*Math.sin(a),i%2?1.32:1.93,1.55*Math.cos(a)];
      rod([1.09*Math.sin(a),.84,1.09*Math.cos(a)],tip,.29,.032,gold);
      oval(tip,[.089,.1,.089],c.light);
    }
    paint(new T.OctahedronGeometry(.2).scale(.8,1.32,.47),'#e72a54',[0,1.12,1.41]);
  } else if(elite){
    ring(.83,1.105,.138,gold);
    for(const s of [-1,1]) rod([s*.72,.83,.84],[s*1.19,1.44,.77],.24,.018,gold);
  }
  if(!zombie && !elite && !c.lean){
    if(sailor){
      rod([0,.71,0],[0,1.04,0],1.1,1.37,snow);
      ring(1.04,1.34,.063,'#253866');
    } else if(!ribbon && !ninja){
      for(const s of [-1,1]) oval([s*1.054,.485,-.016],[.312,.42,.439],accent);
    }
  }
  // Rounded folded ears peek through the ribbon, clear of the filling.
  for(const s of [-1,1]){
    const angle=-s*(zombie?(s===1?1.49:.78):ribbon?.36:.22);
    const ear=new T.Shape();
    ear.moveTo(-.44,0);
    ear.quadraticCurveTo(-.49,.08,-.11,.74);
    ear.quadraticCurveTo(0,.94,.11,.74);
    ear.quadraticCurveTo(.49,.08,.44,0);
    ear.quadraticCurveTo(0,-.14,-.44,0);
    const shell=new T.ExtrudeGeometry(ear,{depth:.13,curveSegments:close?7:3,bevelThickness:.055,bevelSize:.046,bevelSegments:close?3:1});
    paint(shell.scale(.79,.84,1).rotateZ(angle),'#efb76e',[s*.796,.899,.56]);
    paint(new T.ShapeGeometry(ear,close?6:3).scale(.52,.55,1).rotateZ(angle),
      zombie?'#a5bc70':'#ff99ab',[s*.812,.978,.753]);
  }
  // Only the forehead is wrapped. The face sits on the toasted lavash.
  if(!zombie){
    rod([0,.396,0],[0,.702,0],1.083,1.101,sailor?'#253866':accent);
    ring(.423,1.084,.026,gold);
    oval([0,.568,1.076],[.428,.245,.082],gold);
    oval([0,.568,1.104],[.38,.202,.083],ink);
  }
  ring(-.574,.98,.109,zombie?'#604139':sailor?'#253866':accent);
  ring(-.652,.994,.037,elite?gold:snow);
  for(const s of [-1,1]) {
    if(!zombie) oval([s*.322,.566,1.161],[.031,.031,.031],gold);
    if(!closed) {
      oval([s*.575,-.208,.877],[.144,.064,.075],zombie?'#add75b':'#ff809a');
      if(close) for(const d of [-1,1]) oval([s*.566+d*.032,-.204,.953],[.012,.036,.013],snow,-.32);
    }
  }
  if(zombie || closed) {
    arc([[-.123,-.276,1.05],[0,-.21,1.06],[.123,-.276,1.05]],.024,'#512a29');
  } else {
    for(const s of [-1,1]) arc([[0,-.177,1.06],[s*.08,-.237,1.06],[s*.161,-.169,1.05]],.024,'#512a29');
    oval([0,-.139,1.062],[.052,.034,.026],'#ffa6b5');
  }
  if(!zombie && !closed && ribbon){
    const side=c.skill===1?-1:1;
    for(const s of [-1,1]){
      oval([side*1.04+s*.237,.765,.73],[.34,.235,.16],c.color,s*.53);
    }
    oval([side*1.04,.77,.86],[.173,.173,.105],gold);
    oval([side*1.04,.77,.94],[.126,.126,.079],'#ff4882');
  }
  flush(head);
  if(close && !zombie){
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
      for(const t of [-1,1]) oval([s*.43,.013,.054],[.195,.052,.063],zombie?'#476118':'#512a29',t*.78);
      continue;
    }
    if(!zombie && (!close || !c.warrior)) {
      oval([s*.44,.046,-.033],[.312,.241,.138],snow,tilt);
      oval([s*.421,.047,.083],[.182,.219,.063],elite?gold:c.eye);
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
    portraitHeight:zombie?3.3:c.lean?4.25:elite?5.56:5.2,
    pose(time:number, yaw:number, cast:number, muted=false, strength=1, near=0, greeting=0) {
      fabric.color.setScalar(muted ? .16 : closed ? .39 : 1);
      shine.color.copy(fabric.color);
      lavash.material.color.copy(fabric.color);
      aura.visible=spell.visible=halo.visible=!muted && strength>0 && (!closed || cast>0);
      orbit.visible=!muted && strength*near>.02 && (!closed || cast>0);
      const t=time+c.variant*1.573, idle=Math.sin(t*2.32);
      magic.visible=close && !closed && strength>0;
      hand.rotation.z=(zombie?-1.24:ribbon?.31:0)+.14*Math.sin(t*2.5)+cast*(zombie?1.35:.21)+.32*greeting;
      hand.rotation.x=zombie?.65+.11*idle:0;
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
      torso.rotation.z=zombie?.103*idle-.261:elite?.02*idle:ribbon?.067*idle+.057:ninja?.033*idle-.116:.035*idle;
      if(zombie) {
        torso.position.y=1.29+idle*.071;
      }
      else torso.position.y=(c.lean?1.82:2.15)+idle*(elite?.059:ribbon?.074:.028);
      head.rotation.y=.115*Math.sin(t*1.5);
      head.rotation.z=(zombie?.13:ribbon?.081:.035)*Math.cos(t*1.92)+.06*cast;
      if(zombie) head.rotation.x=.26+.075*idle;
      eyes.scale.y=1-.965*Math.pow(Math.max(0,Math.cos(t*1.64)),176);
      eyes.position.x=.03*Math.sin(t*1.3);
      head.rotation.z+=greeting*.138;
      eyes.scale.x=1+.06*greeting;
      const bounce=closed?0:Math.sin(Math.PI*Math.min(1,cast))**2;
      body.position.y=.16*bounce+.195*greeting;
      body.scale.set(1+.028*cast,1-.035*cast,1+.028*cast);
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
