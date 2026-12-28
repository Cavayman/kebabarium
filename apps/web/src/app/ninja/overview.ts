import * as T from 'three';
import { figurine } from './figurine';
import { costume, hats, hat, power } from './ninja';
import type { Actor } from './stage.component';

// Render the actual models into a small GPU atlas once. Dense city views cost one
// instanced draw; the camera switches back to articulated figures at street scale.
export function overview(renderer:T.WebGLRenderer, lights:T.Light[], sample:Actor) {
  const scores=[null,2,3.5,4,4.7,5];
  const target=new T.WebGLRenderTarget(128*hats.length,160*scores.length,{samples:2});
  const studio=new T.Scene();
  for(const light of lights) studio.add(light.clone());
  const camera=new T.OrthographicCamera(0,5*hats.length,6.25*scores.length,0,.1,100);
  camera.position.z=50;
  const colors=['#838aa2','#a1bdc8','#a093bf','#c1b6a0','#76c439','#90b22b','#89cd60','#aec553',
    '#78aaca','#d08a94','#9683bf','#66af92',
    '#5686ec','#1ba89f','#b463de','#ff7855','#ff7716','#ed3933','#ffb414','#e7527e',
    '#ffce45','#ff7534','#ff356d','#ffbf21'];
  const columns=hats.length;
  const models=Array.from({length:columns*scores.length},(_,i)=>{
    const color=colors[i%colors.length]!;
    const c=costume({...sample.place,status:'open',reviewCount:[0,10,100,500][i%4]!,score:scores[Math.floor(i/columns)]!,id:500+i});
    const model=figurine({...c,color,king:false,hat:hats[i%columns]!,skill:i%4,warrior:i%2===0},false,'eco');
    model.root.position.set(2.5+5*(i%columns),.35+6.25*Math.floor(i/columns),0);
    model.root.rotation.x=.16;
    model.pose(.84+i*.37,.13,0,false,0,0);
    studio.add(model.root);
    return model;
  });
  const prev=renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(target);
    renderer.render(studio,camera);
  } finally {
    renderer.setRenderTarget(prev);
    models.forEach(m=>m.destroy());
  }
  const geo=new T.PlaneGeometry(1,1);
  const material=new T.ShaderMaterial({
    uniforms:{tiles:{value:target.texture}},
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 tex; varying float light;
      void main(){
        tex=(uv+instanceColor.xy)/vec2(${hats.length}.,${scores.length}.);
        light=instanceColor.z;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec2 tex; varying float light; uniform sampler2D tiles;
      void main(){
        vec4 pixel=texture2D(tiles,tex);
        if(pixel.a<.04) discard;
        gl_FragColor=vec4(pixel.rgb*light,pixel.a);
        #include <colorspace_fragment>
      }`
  });
  const dummy=new T.Object3D(), params=new T.Color();
  const mesh=new T.InstancedMesh(geo,material,4096);
  mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.count=0;
  return {
    mesh,
    draw(actors:Actor[],height:number,time:number,dimmed:Set<number>){
      mesh.count=Math.min(actors.length,mesh.instanceMatrix.count);
      for(let i=0;i<mesh.count;i++){
        const {place:p,size,x,y}=actors[i]!;
        const row=power(p);
        const clock=time*2.24+p.id;
        const scale=size*.212;
        const sob=row===1?Math.max(0,Math.sin(2*clock))**3:0;
        const rise=scale*(1+.022*Math.sin(clock)-.17*sob);
        dummy.rotation.z=.027*Math.sin(clock)+sob*.092*Math.sin(8*clock);
        const pivot=(6.25/2-.35)*rise;
        dummy.position.set(x-pivot*Math.sin(dummy.rotation.z),height-y+pivot*Math.cos(dummy.rotation.z),-100);
        dummy.scale.set(5*scale*(1+.11*sob),6.25*rise,1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i,dummy.matrix);
        mesh.setColorAt(i,params.setRGB(row===1||p.status==='dead'?0:hats.indexOf(hat(p.id)),row,dimmed.has(p.id)?.13:p.status==='dead'?.32:1));
      }
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
    },
    destroy(){
      mesh.removeFromParent();
      mesh.dispose();
      geo.dispose();
      material.dispose();
      target.dispose();
    }
  };
}
