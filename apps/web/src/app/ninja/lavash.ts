import * as T from 'three';

// Periodic value noise. The same baked scorch pattern wraps around the tortilla without a seam.
function noise(u:number,v:number,n:number) {
  const x=u*n,y=v*n,ix=Math.floor(x),iy=Math.floor(y);
  const hash=(a:number,b:number)=>{
    const i=Math.imul((a+n)%n,73856093)^Math.imul(b,19349663);
    return ((Math.imul(i^(i>>>13),1597334677)>>>0)/4294967296);
  };
  const ease=(f:number)=>f*f*(3-2*f);
  const t=ease(x-ix),s=ease(y-iy);
  return (1-s)*((1-t)*hash(ix,iy)+t*hash(ix+1,iy))+s*((1-t)*hash(ix,iy+1)+t*hash(ix+1,iy+1));
}

export function toastedWrap(segments:number,close:boolean,dough:string,slump:number){
  // One rounded pocket, from the tucked bottom to the wavy open edge.
  const geo=new T.CylinderGeometry(1,1,1,close?segments*3:32,close?44:18,true);
  const pos=geo.getAttribute('position'), uv=geo.getAttribute('uv');
  for(let i=0;i<pos.count;i++){
    const u=uv.getX(i),v=uv.getY(i),a=u*Math.PI*2;
    const edge=.98-1.85*(v-.55)**2-.78*v**9;
    const seam=Math.atan2(Math.sin(a-edge),Math.cos(a-edge));
    const r=(1.01+.167*Math.sin(v*2.83))*Math.sqrt(Math.max(0,1-(1-v)**10))
      *(1+.009*Math.cos(a*6+v*4)+.041*Math.exp(-((seam/.088)**2)));
    const y=-2.79+3.9*v+v**6*(.04*Math.sin(a*6)-.12*Math.cos(a));
    // Crimp the sides of tired wraps, keeping the face and rim attached.
    const dent=slump*Math.sin(Math.PI*v)**2*Math.sin(a)**2;
    pos.setXYZ(i,Math.sin(a)*r*(1+dent*(.15*Math.sin(12*v+2*a)-.1)),
      y+dent*.09*Math.cos(a*3),Math.cos(a)*r);
  }
  geo.computeVertexNormals();
  const width=close?768:96,height=width/3;
  const tone=new T.Color(dough).convertLinearToSRGB();
  const data=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const u=x/width,v=y/height, p=(y*width+x)*4;
    const grain=noise(u,v,320)-.5;
    const blister=noise(u,v*.47,33)*.52+noise(u,v*.48,67)*.31+noise(u,v*.5,128)*.17;
    const toast=Math.max(0,blister+grain*.15-.52)*1.94;
    const delta=u*Math.PI*2-(.98-1.85*(v-.55)**2-.78*v**9);
    const fold=Math.exp(-Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta))-.054)*24);
    const grill=Math.pow(Math.max(0,Math.sin((v+u*.36)*46+blister)),6)*.065;
    const cheek=Math.max(0,1-Math.min(u,1-u)*5)*Math.max(0,1-Math.abs(v-.57)*3);
    const brown=Math.min(1,toast*.69+grill+fold*.55)*(1-.82*cheek);
    const tint=grain*17-12*(1-v)+10*(noise(u,v,14)-.5);
    data[p]=Math.min(255,255*tone.r*(1-.42*brown)+tint);
    data[p+1]=Math.min(255,255*tone.g*(1-.56*brown)+tint);
    data[p+2]=Math.max(0,255*tone.b*(1-.67*brown)+tint);
    data[p+3]=255;
  }
  const map=new T.DataTexture(data,width,height);
  map.colorSpace=T.SRGBColorSpace;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({map,roughness:.81,side:T.DoubleSide}));
  mesh.name='lavash';
  return mesh;
}
