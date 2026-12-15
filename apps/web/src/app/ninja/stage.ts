import * as T from 'three';
import { figurine } from './figurine';
import { costume } from './ninja';
import type { Actor } from './stage.component';
import { pixelRatio, profiles, type Graphics, type Quality } from './graphics';

export function stage(canvas: HTMLCanvasElement, close:boolean, frames:Graphics['frames']) {
  const renderer = new T.WebGLRenderer({canvas, alpha:true, antialias:close || !matchMedia('(pointer:coarse)').matches, powerPreference:'low-power'});
  let quality:Quality='normal', strength=.8, proximity=0, armed=true;
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1,1,1,-1,1,5000);
  camera.position.z=2400;
  const sun = new T.DirectionalLight('#ffefdc',2.35);
  sun.position.set(-4,7,5);
  const rim = new T.DirectionalLight('#a6d8ff',3.5);
  rim.position.set(3,4,-4);
  scene.add(new T.HemisphereLight('#fff4ff','#d0c4ff',1.55),sun,rim);
  const models = new Map<number,ReturnType<typeof figurine>>();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let frame=0,last=-100,dirty=true, w=0,h=0;
  let actors:Actor[]=[];
  let dimmed = new Set<number>();
  let angle=0, castAt=-5000;
  const resize = new ResizeObserver(()=>{dirty=true});
  resize.observe(canvas);
  function draw(now:number) {
    frame=requestAnimationFrame(draw);
    if(document.hidden || (!dirty && (!actors.length || reduced.matches || now-last < 1000/profiles[quality].fps-1))) return;
    last=now;
    if(dirty && (w!==canvas.clientWidth || h!==canvas.clientHeight)) {
      w=canvas.clientWidth; h=canvas.clientHeight;
      renderer.setPixelRatio(pixelRatio(quality,w,h,close));
      renderer.setSize(w,h,false);
      camera.left=0; camera.right=w; camera.top=h; camera.bottom=0;
      camera.updateProjectionMatrix();
    }
    dirty=false;
    if(!w || !h) return;
    const t = reduced.matches ? 0 : now/1000;
    const cast = reduced.matches ? 0 : Math.sin(Math.PI*Math.min(1,(now-castAt)/1450));
    for(const a of actors) {
      const model=models.get(a.place.id)!;
      const scale=close ? Math.min(w/4.96,h/6.21) : a.size*.197;
      model.root.scale.setScalar(scale);
      model.root.position.set(close?w/2:a.x,close?(h-5.86*scale)/2:h-a.y,0);
      model.root.rotation.x=close?.075:.185;
      const idle = !close && !reduced.matches ? proximity*Math.pow(Math.max(0,Math.sin(t*1.8+a.place.id)),4) : 0;
      model.pose(t,angle+(close?-.26+Math.sin(t*.98)*.16:.24*Math.sin(t+a.place.id)),Math.max(cast,idle)*strength,dimmed.has(a.place.id),strength,proximity);
    }
    renderer.render(scene,camera);
    if(actors.length) frames[close?'portrait':'ninjas']++;
  }
  frame=requestAnimationFrame(draw);
  return {
    update(next:Actor[], yaw:number, casting:boolean, muted:Set<number>, near:number, settings:{quality:Quality;magic:number}) {
      if(quality!==settings.quality) {
        models.forEach(m=>m.destroy());
        models.clear();
        quality=settings.quality;
        w=0;
      }
      strength=settings.magic/100;
      proximity=near;
      if(near<.35 || !next.length) armed=true;
      if(!close && armed && near>.68 && next.length) {
        castAt=performance.now();
        armed=false;
      }
      dimmed=muted;
      angle=yaw;
      if(casting && performance.now()-castAt>=1450) castAt=performance.now();
      actors=next;
      dirty=true;
      for(const [id,model] of models) model.root.visible=next.some(a=>a.place.id===id);
      for(const a of next) {
        if(!models.has(a.place.id)){
          const model=figurine(costume(a.place),close,quality);
          scene.add(model.root);
          models.set(a.place.id,model);
        }
      }
      // Retain offscreen figures while panning, with a hard cap across rank/city changes.
      for(const [id,model] of models) if(!model.root.visible && models.size>10) {
        model.destroy();
        models.delete(id);
      }
    },
    destroy(){
      cancelAnimationFrame(frame);
      resize.disconnect();
      models.forEach(m=>m.destroy());
      renderer.dispose();
    },
  };
}
