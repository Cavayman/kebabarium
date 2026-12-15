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

export function toastedWrap(segments:number,close:boolean){
  const geo=new T.CylinderGeometry(1.092,.925,1.9,close?segments*4:16,close?32:4,true);
  const pos=geo.getAttribute('position');
  const uv=geo.getAttribute('uv');
  for(let i=0;i<pos.count;i++){
    const u=uv.getX(i),v=uv.getY(i),a=u*Math.PI*2;
    const seam=Math.abs(u-.59-.048*v);
    const r=1+.012*Math.cos(a*7)+.009*Math.sin(a*11+v*6)+.038*Math.exp(-seam*87)
      +.013*(noise(u,v,26)-.5);
    // The exposed tortilla carries the face. Tuck the folds under the headband.
    const fitted=r*(.925+.075*Math.max(0,(v-.8)/.2)+.1*Math.max(0,Math.min(1,(.65-v)*9)));
    pos.setXYZ(i,pos.getX(i)*fitted,pos.getY(i)+.16+v*v*(.04*Math.sin(a*6)-.12*Math.cos(a)),pos.getZ(i)*fitted);
  }
  geo.computeVertexNormals();
  const width=close?768:96,height=width/3;
  const data=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const u=x/width,v=y/height, p=(y*width+x)*4;
    const grain=noise(u,v,320)-.5;
    const blister=noise(u,v*.47,33)*.52+noise(u,v*.48,67)*.31+noise(u,v*.5,128)*.17;
    const toast=Math.max(0,blister+grain*.15-.52)*1.94;
    const fold=Math.exp(-Math.abs(u-.598-.048*v)*210);
    const grill=Math.pow(Math.max(0,Math.sin((v+u*.36)*46+blister)),6)*.16;
    const cheek=Math.max(0,1-Math.min(u,1-u)*5)*Math.max(0,1-Math.abs(v-.42)*3);
    const brown=Math.min(1,toast+grill+fold*.38)*(1-.82*cheek);
    const tint=grain*17-12*(1-v)+10*(noise(u,v,14)-.5);
    data[p]=Math.min(255,255-101*brown+tint);
    data[p+1]=Math.min(255,227-161*brown+tint);
    data[p+2]=Math.max(0,171-145*brown+tint);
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
