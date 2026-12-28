import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { toastedWrap } from './lavash';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { costume } from './ninja';
import { profiles, type Quality } from './graphics';

type XYZ = [number, number, number];
const up = new T.Vector3(0,1,0);
const ink = '#17152e', gold = '#ffcf65', snow = '#fff3da';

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
  const hand = joint(torso,1.02,-.33,.24);
  const eyes = joint(head,0,-.51,1.13), pan = joint(hand,.765,.53,.13), snack = joint(pan,0,.12,0);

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
  const zombie=c.tier==='zombie', elite=c.tier==='elite', closed=c.tier==='closed';
  const sad=zombie||c.lean;
  const toast='#c27839', dough=c.dough, cheese='#ffb72f';
  const height=(.76+.08*c.age)*(zombie?.72:c.lean?.91:elite?.98:1);
  const width=(1.04+c.age*.017)*(zombie?1.09:c.lean?.88:elite?1.05:.97)*(1+.024*(c.skill-1.5));
  const depth=1.04+c.age*.017;
  const base=.42+1.6*height;
  torso.scale.set(width,height,depth);
  torso.position.y=base;
  for(const side of [-1,1]) {
    rod([side*.424,.11,0],[side*.389,.78,0],.065,.078,'#5e321e');
    oval([side*.492,.119,.059],[.199,.12,.242],toast);
    oval([side*.499,.167,.072],[.18,.086,.221],dough);
  }
  flush(body);
  const panels=close?80:32;
  function sheet(from:number,to:number,rows:number,color:string,
      point:(angle:number,v:number)=>XYZ) {
    const g=new T.PlaneGeometry(1,1,panels,rows);
    const p=g.attributes['position']!;
    for(let i=0;i<p.count;i++){
      const a=from+(to-from)*(i%(panels+1))/panels;
      p.setXYZ(i,...point(a,1-Math.floor(i/(panels+1))/rows));
    }
    g.computeVertexNormals();
    paint(g,color,[0,0,0]);
  }
  const around=(a:number,y:number,r:number):XYZ=>[Math.sin(a)*r,y,Math.cos(a)*r];
  const drink=joint(torso,-1.5,.07,.356);
  const buddy=c.skill===1;
  const palm:XYZ=buddy?[-1.42,-.234,.35]:[-.985,-.693,.693];
  arc([[-1,-.19,.1],[-1.399,-.49,.279],palm],.062,'#713815');
  oval(palm,[.134,.15,.142],dough);
  flush(torso);
  if(buddy){
    rod([0,-.263,0],[0,.406,0],.272,.356,'#ffe6c1');
    rod([0,-.123,0],[0,.273,0],.298,.348,'#cb8564');
    ring(.423,.36,.044,'#583025');
    oval([0,.43,0],[.364,.082,.364],'#6a3727');
    rod([0,.46,0],[-.101,.929,0],.044,.044,'#81a956');
    for(const side of [-1,1]){
      oval([side*.127,.108,.308],[.041,.056,.036],ink);
      oval([side*.178,.016,.274],[.053,.03,.024],'#ff827f');
    }
    arc([[-.058,.04,.332],[0,-.003,.334],[.058,.04,.332]],.016,ink);
    flush(drink);
  }
  arc([[0,0,0],[.344,-.057,.048],[.489,.225,.123]],.062,'#713815');
  oval([.49,.209,.113],[.129,.146,.147],dough);
  flush(hand);
  // Cast iron skillet, brass rivet and a little halloumi flip.
  rod([-.332,-.335,-.032],[0,0,0],.065,.065,'#643721');
  oval([-.214,-.211,.033],[.046,.045,.04],gold);
  rod([0,-.07,0],[0,.066,0],.32,.446,ink);
  ring(.069,.442,.023,'#9098a6');
  flush(pan);
  paint(new RoundedBoxGeometry(.53,.14,.38,1,.05),cheese,[0,.04,0]);
  for(const i of [-1,0,1]) oval([i*.13,.108,0],[.027,.012,.155],toast);
  flush(snack);
  const lavash=toastedWrap(segments,close,c.dough,zombie?1:c.lean?.46:0);
  head.add(lavash);
  const rim:XYZ[]=[];
  for(let i=0;i<=32;i++){
    const a=i*Math.PI/16;
    rim.push([Math.sin(a)*1.067,1.1+.042*Math.sin(a*6)-.124*Math.cos(a),Math.cos(a)*1.067]);
  }
  arc(rim,.052,'#ffdf99');
  oval([0,zombie?1.023:1.078,0],[1.04,zombie?.131:.24,1.04],zombie?'#59412d':'#934520');
  const fries=zombie?0:c.lean?3:c.maxed?14:elite?10:7;
  for(let i=0;i<fries;i++){
    const a=i*2.4+c.variant*.45, len=.74+.42*Math.cos(i*7.8);
    const fry=new RoundedBoxGeometry(.17,len*(c.maxed?1.09:c.lean?.68:1),.184,1,.03);
    fry.rotateZ(.12+.41*Math.sin(i*4)).rotateY(a);
    paint(fry,i%2?'#ffbf40':'#ffdb6b',[.631*Math.sin(a),(c.lean?1.39:1.255)+.21*Math.sin(a*2),.625*Math.cos(a)]);
  }
  // Carved meat, browned edges, tomato, pickles and a drizzle of sauce.
  const pieces=zombie?3:c.lean?6:close?38:17;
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
      [r*Math.sin(a),(zombie?1.28:c.lean?1.44:1.51)-r*.27-.127*Math.cos(a),r*Math.cos(a)]);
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
  // Ruffled lettuce fans with pale ribs, charred tomato wedges and herbs.
  for(let i=0;i<(zombie?2:c.lean?4:10);i++){
    const a=i*2.4+c.variant*.51;
    const leaf=new T.SphereGeometry(1,close?18:8,close?10:5);
    const p=leaf.attributes['position']!;
    for(let j=0;j<p.count;j++){
      const x=p.getX(j),y=p.getY(j),z=p.getZ(j);
      const curl=.052*Math.sin(13*x+3*y)+.026*Math.sin(21*x);
      p.setXYZ(j,x*.32,y*.22+curl,.074*z+.164*y-.09*x*x+curl);
    }
    leaf.computeVertexNormals();
    leaf.rotateY(a);
    const y=(zombie?1.028:c.lean?1.157:1.257)-.118*Math.cos(a);
    paint(leaf,zombie?'#b6a04b':i%2?'#80bb2e':'#b5d842',around(a,y,.95));
    if(close) rod(around(a,y-.09,.97),around(a,y+.159,1.142),.024,.006,'#dfed83');
    if(i%3===0&&!zombie){
      const wedge=new T.SphereGeometry(1,close?18:8,8).scale(.285,.217,.111).rotateZ(.29).rotateY(a+.28);
      paint(wedge,'#ed3824',around(a+.28,y+.094,.913));
      if(close) for(let j=-1;j<=1;j++) oval(around(a+.28+j*.095,y+.154+j*.018,1.025),[.024,.049,.021],'#ffc66b',j*.54);
    }
  }
  if(elite) {
    const drip=(a:number)=>.112+.24*Math.pow(Math.max(0,Math.cos(7*a+.6)),4);
    sheet(-Math.PI,Math.PI,9,cheese,(a,v)=>{
      const y=1.147-.126*Math.cos(a)-(1-v)*drip(a);
      return around(a,y,1.076+.071*Math.sin(Math.PI*v)-.054*Math.pow(v,5));
    });
    for(let i=-3;i<=3;i++){
      const a=(i*Math.PI*2-.6)/7;
      oval(around(a,.847-.126*Math.cos(a),1.088),[.083,.115,.072],cheese);
    }
    if(c.maxed&&c.king) for(let i=-1;i<=1;i++){
      const x=i*.51, y=1.53-Math.abs(i)*.2;
      // Curl the tip into a single continuous flame.
      for(const inner of [false,true]){
        const g=new T.SphereGeometry(1,close?16:8,close?20:10);
        const p=g.attributes['position']!;
        for(let j=0;j<p.count;j++){
          const v=(p.getY(j)+1)/2;
          const r=(inner?.145:.267)*(1.1-v);
          p.setXYZ(j,p.getX(j)*r+.129*Math.sin(v*6.3)+v*.145,v*(inner?.51:.843),p.getZ(j)*r);
        }
        g.computeVertexNormals();
        paint(g,inner?'#ffdb34':'#ff5422',[x,y,inner?.31:.19]);
      }
    }
  }
  if(c.king) {
    // Scalloped gold circlet, with a raised rim and a ruby on the front.
    const peaks=8, top=c.maxed?.66:.43;
    const crown=(a:number,v:number):XYZ=>{
      const tip=Math.pow((1+Math.cos(peaks*a))/2,2);
      return around(a,1.20+v*(.31+top*tip),1.144+v*(.045+.105*tip));
    };
    sheet(-Math.PI,Math.PI,3,'#ffb41c',crown);
    sheet(Math.PI,-Math.PI,3,'#e08b1c',crown);
    ring(1.203,1.146,.058,'#ffe087');
    ring(1.32,1.166,.041,'#be5d0b');
    for(let i=0;i<peaks;i++){
      const a=2*Math.PI*i/peaks;
      oval(crown(a,1),[.088,.092,.088],gold);
      const gem=around(a,1.49,1.215);
      paint(new T.OctahedronGeometry(.151).scale(.94,1.24,.57).rotateY(a),i%2?'#10b881':'#ef1832',gem);
    }
  }
  for(const side of [-1,1]){
    oval([side*.588,-.724,1.032],[.176,.091,.049],'#ff6965');
    oval([side*.565,-.695,1.081],[.052,.023,.014],'#ffb9a0');
    oval([side*.354,-.133,1.103],[.106,.029,.037],'#7b3b23',side*(sad?-.39:.156));
  }
  if(sad || closed) {
    arc([[-.14,-.775,1.17],[0,-.694,1.185],[.14,-.775,1.17]],.034,'#522614');
  } else {
    oval([0,-.748,1.165],[.164,.127,.056],'#501f23');
    oval([0,-.798,1.213],[.104,.056,.019],'#ff8177');
  }
  const drops:T.Group[]=[];
  if(zombie){
    oval([0,-.927,1.175],[.178,.192,.062],'#361934');
    oval([0,-1.012,1.228],[.108,.075,.025],'#fa7995');
    for(const side of [-1,1]) oval([side*.37,-.653,1.159],[.177,.071,.051],'#63e2ff');
  }
  // Irregular toasted blisters and sesame on the continuous tortilla.
  for(let i=0;i<11+c.skill;i++){
    const a=i*2.4+.29*c.variant;
    const y=-2.044+(i%5)*.198;
    const v=(y+2.79)/3.9;
    const r=(1.01+.167*Math.sin(v*2.83))*Math.sqrt(1-(1-v)**10);
    oval(around(a,y,r),[.049,.072,.046],sad?(i%3?'#695399':'#c3d7fe'):i%3?'#d88f3e':'#ffe093',.49*i);
  }
  switch(c.hat){
    case 'chef':
      rod([0,1.12,0],[0,1.98,0],1.1,1.22,'#fff4dd');
      for(let i=0;i<6;i++){
        const a=i*Math.PI/3;
        oval(around(a,2.14,.62),[.66,.52,.66],i%2?'#fffaf0':'#f7e8cf');
      }
      oval([0,2.4,0],[.7,.46,.7],'#fffaf0');
      ring(1.2,1.11,.1,'#d8392f');
      break;
    case 'headphones':
      for(const side of [-1,1]){
        oval([side*1.13,.2,.02],[.34,.6,.5],'#2b1a5c');
        oval([side*1.3,.2,.1],[.24,.44,.38],'#5fe3d6');
      }
      arc([[-1.24,.3,0],[-1.12,1.5,0],[0,2.2,0],[1.12,1.5,0],[1.24,.3,0]],.125,'#5fe3d6');
      break;
    case 'cap':
      oval([0,1.16,-.04],[1.24,1.08,1.22],'#d9363e');
      oval([.22,1.12,1.06],[.98,.11,.9],'#f0524a');
      oval([0,2.26,-.04],[.15,.11,.15],gold);
      oval([0,1.62,1.02],[.34,.3,.12],snow);
      break;
    case 'glasses':
      for(const side of [-1,1]){
        oval([side*.46,-.5,1.2],[.42,.31,.11],'#17122b');
        oval([side*.46-.12,-.4,1.31],[.13,.045,.014],'#9fe4ff',.46);
      }
      rod([-.3,-.45,1.24],[.3,-.45,1.24],.055,.055,ink);
      break;
    case 'beanie':
      oval([0,1.12,0],[1.2,1.16,1.18],'#2f8f7f');
      for(let i=0;i<14;i++) oval(around(i*Math.PI/7,1.12,1.1),[.22,.27,.22],i%2?'#fff0d2':'#f3d7a4');
      oval([0,2.42,0],[.36,.36,.36],'#ff9a5a');
      break;
    case 'cowboy':
      for(const side of [-1,1]){
        oval([side*.24,-.74,1.2],[.3,.115,.1],'#3a1a12',side*.24);
        oval([side*.52,-.66,1.13],[.15,.07,.07],'#3a1a12',side*.75);
      }
      rod([0,1.3,0],[0,1.42,0],1.36,1.36,'#6a3b23');
      rod([0,1.42,0],[0,2,0],.86,.98,'#7c4a2b');
      ring(1.5,.98,.07,'#ffb648');
  }
  flush(head);
  for(const side of [-1,1]){
    const x=side*.345;
    if(closed) oval([x,0,0],[.124,.026,.054],ink);
    else {
      const size=(zombie?.194:.157)-c.age*.009;
      oval([x,0,0],[size,zombie?.192:c.lean?.127:size*1.18,.089],'#421f18');
      oval([x-.041,.061,.078],[.046,.05,.018],snow);
      oval([x+.043,-.061,.08],[.024,.025,.012],'#ffc99a');
    }
  }
  flush(eyes,true);
  if(zombie) for(const side of [-1,1]){
    const drop=joint(head,side*.4,-.8,1.19);
    drop.name='tear';
    oval([0,0,0],[.141,.194,.109],'#30cfff');
    rod([0,.076,0],[0,.325,0],.125,.006,'#30cfff');
    oval([-.047,.042,.093],[.043,.061,.023],'#efffff');
    flush(drop,true);
    drops.push(drop);
  }
  return {
    root,
    portraitHeight:base+(c.maxed?3.79:3.35)*height,
    pose(time:number, yaw:number, cast:number, muted=false, strength=1, near=0, greeting=0) {
      fabric.color.setScalar(muted ? .16 : closed ? .39 : 1);
      shine.color.copy(fabric.color);
      lavash.material.color.copy(fabric.color);
      const t=time+c.variant*1.573, idle=Math.sin(t*2.32);
      root.rotation.y=yaw;
      const sob=zombie?Math.max(0,Math.sin(t*4.6))**3:0;
      const bounce=elite?Math.max(0,Math.sin(t*3.3))**3:0;
      const stretch=1-.159*sob+.035*bounce+.017*idle;
      torso.scale.set(width*(1+.095*sob-.032*bounce),height*stretch,depth);
      torso.position.y=base+1.54*height*(stretch-1);
      torso.rotation.z=(sad?-.108:0)+.046*idle+.085*sob*Math.sin(t*19)+.051*bounce;
      torso.rotation.x=zombie?.028+.085*sob:0;
      for(let i=0;i<drops.length;i++){
        const drop=drops[i]!, progress=(t*.96+i*.5)%1;
        drop.position.y=-.79-1.54*progress**2;
        drop.position.x=(i===0?-1:1)*(.39+.263*progress);
        drop.scale.setScalar(Math.min(1,.54+progress*4,(1-progress)*6));
      }
      head.rotation.y=.093*Math.sin(t*1.5);
      head.rotation.z=.016*Math.cos(t*1.92)+greeting*.042;
      drink.rotation.z=-.1+.09*idle;
      drink.position.y=.07+.033*idle;
      eyes.scale.y=(1-.84*sob)*(1-.966*Math.pow(Math.max(0,Math.cos(t*1.64)),176));
      body.position.y=.14*cast+.195*greeting;
      const phase=((t*(.29+c.skill*.024))%1);
      const flip=closed?0:Math.max(cast,Math.sin(Math.PI*Math.min(1,phase*2.4))*strength);
      hand.rotation.z=(sad?-.39:0)+.46*sob+.09*idle+.32*flip;
      // Rotate around the grip and launch the cheese vertically, clear of the face.
      pan.rotation.z=-hand.rotation.z+.065*flip;
      const cos=Math.cos(pan.rotation.z), sin=Math.sin(pan.rotation.z);
      pan.position.x=.49+.3*cos-.30*sin;
      pan.position.y=.209+.3*sin+.30*cos;
      snack.position.y=.12+flip*(1.1+.32*near);
      snack.rotation.z=Math.PI*2*flip;
      snack.position.x=.13*flip;
      pan.visible=!closed && strength>0;
      hand.rotation.z+=pan.visible?0:.4*idle;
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
