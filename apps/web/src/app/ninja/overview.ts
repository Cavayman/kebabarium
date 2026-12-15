import * as T from 'three';
import { figurine } from './figurine';
import { costume } from './ninja';
import type { Actor } from './stage.component';

// Render the actual models into a small GPU atlas once. Dense city views cost one
// instanced draw; the camera switches back to articulated figures at street scale.
export function overview(renderer:T.WebGLRenderer, lights:T.Light[], sample:Actor) {
  const target=new T.WebGLRenderTarget(512,640,{samples:2});
  const studio=new T.Scene();
  for(const light of lights) studio.add(light.clone());
  const camera=new T.OrthographicCamera(0,20,25,0,.1,100);
  camera.position.z=50;
  const scores=[null,2,4,4.9];
  const colors=['#838aa2','#a1bdc8','#a093bf','#c1b6a0','#76c439','#90b22b','#89cd60','#aec553',
    '#5686ec','#1ba89f','#b463de','#ff7855','#ff7716','#ed3933','#ffb414','#e7527e'];
  const models=colors.map((color,i)=>{
    const c=costume({...sample.place,status:'open',score:scores[Math.floor(i/4)]!,id:500+i});
    const model=figurine({...c,color},false,'eco');
    model.root.position.set(2.5+5*(i%4),.35+6.25*Math.floor(i/4),0);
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
        tex=(uv+instanceColor.xy)*.25;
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
        const row=p.status==='dead'||p.score==null?0:p.score<3?1:p.score<4.7?2:3;
        const clock=time*2.24+p.id;
        dummy.position.set(x,height-y+size*.586,-100);
        dummy.rotation.z=(row===1?.09:.033)*Math.sin(clock);
        dummy.scale.set(size,size*(1.25+.029*Math.sin(clock)),1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i,dummy.matrix);
        mesh.setColorAt(i,params.setRGB(p.id%4,row,dimmed.has(p.id)?.13:p.status==='dead'?.32:1));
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
