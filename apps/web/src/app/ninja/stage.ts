import * as T from 'three';
import { figurine } from './figurine';
import { costume } from './ninja';
import type { Actor } from './stage.component';

export function stage(canvas: HTMLCanvasElement, close:boolean) {
  const renderer = new T.WebGLRenderer({canvas, alpha:true, antialias:close || !matchMedia('(pointer:coarse)').matches, powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,close?2:1.35));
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
    if(document.hidden || (!dirty && (!actors.length || reduced.matches || now-last < (close?22:49)))) return;
    last=now;
    if(dirty && (w!==canvas.clientWidth || h!==canvas.clientHeight)) {
      w=canvas.clientWidth; h=canvas.clientHeight;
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
      model.pose(t,angle+(close?-.26+Math.sin(t*.98)*.16:.24*Math.sin(t+a.place.id)),cast,dimmed.has(a.place.id));
    }
    renderer.render(scene,camera);
  }
  frame=requestAnimationFrame(draw);
  return {
    update(next:Actor[], yaw:number, casting:boolean, muted:Set<number>) {
      dimmed=muted;
      angle=yaw;
      if(casting && performance.now()-castAt>=1450) castAt=performance.now();
      actors=next;
      dirty=true;
      for(const [id,model] of models) model.root.visible=next.some(a=>a.place.id===id);
      for(const a of next) {
        if(!models.has(a.place.id)){
          const model=figurine(costume(a.place),close);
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
