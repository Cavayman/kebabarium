import * as T from 'three';
import { figurine } from './figurine';
import { overview } from './overview';
import { costume, maturity } from './ninja';
import type { Actor } from './stage.component';
import { pixelRatio, profiles, type Graphics, type Quality } from './graphics';

export function stage(canvas: HTMLCanvasElement, close:boolean, frames:Graphics['frames'], firstPaint?:()=>void) {
  const renderer = new T.WebGLRenderer({canvas, alpha:true, antialias:close || !matchMedia('(pointer:coarse)').matches, powerPreference:'low-power'});
  let quality:Quality='normal', strength=.8, proximity=0, armed=true;
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1,1,1,-1,1,5000);
  camera.position.z=2400;
  const sun = new T.DirectionalLight('#ffefdc',2.35);
  sun.position.set(-4,7,5);
  const rim = new T.DirectionalLight('#a6d8ff',3.5);
  rim.position.set(3,4,-4);
  const lights=[new T.HemisphereLight('#fff4ff','#d0c4ff',1.55),sun,rim];
  scene.add(...lights);
  let city:ReturnType<typeof overview>|undefined;
  let distant:Actor[]=[];
  const models = new Map<number,ReturnType<typeof figurine>>();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let frame=0,last=-100,dirty=true, w=0,h=0;
  let actors:Actor[]=[];
  let dimmed = new Set<number>();
  let angle=0, castAt=-5000;
  let reaction=-1, reactedAt=-5000;
  let enteredAt:number|undefined;
  const resize = new ResizeObserver(()=>{dirty=true});
  resize.observe(canvas);
  function draw(now:number, cameraMove=false) {
    if(!cameraMove) frame=requestAnimationFrame(draw);
    if(document.hidden || (!dirty && ((!actors.length && !distant.length) || reduced.matches || now-last < 1000/profiles[quality].fps-1))) return;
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
    if(close && actors.length) enteredAt??=now;
    const greeting=enteredAt===undefined || reduced.matches ? 0 :
      Math.sin(Math.PI*Math.min(1,Math.max(0,(now-enteredAt-280)/550)))**2;
    const cast = reduced.matches ? 0 : Math.sin(Math.PI*Math.min(1,(now-castAt)/1450));
    for(const a of actors) {
      const model=models.get(a.place.id)!;
      const scale=close ? Math.min(w/5.25,h/5.7) : a.size*.212;
      model.root.scale.setScalar(scale);
      model.root.position.set(close?w/2:a.x,close?(h-model.portraitHeight*scale)/2:h-a.y,0);
      model.root.rotation.x=close?.13:.185;
      const idle = !close && !reduced.matches ? proximity*Math.pow(Math.max(0,Math.sin(t*1.8+a.place.id)),4) : 0;
      const burst = !reduced.matches && reaction===a.place.id ? Math.sin(Math.PI*Math.min(1,(now-reactedAt)/1100)) : 0;
      model.pose(t,angle+(close?-.26+Math.sin(t*.98)*.16:.24*Math.sin(t+a.place.id)),Math.max(cast,idle,burst)*strength,dimmed.has(a.place.id),strength,proximity,greeting);
    }
    city?.draw(distant,h,t,dimmed);
    renderer.render(scene,camera);
    if(actors.length || distant.length) {
      frames[close?'portrait':'ninjas']++;
      firstPaint?.();
      firstPaint=undefined;
    }
  }
  frame=requestAnimationFrame(draw);
  return {
    paintCamera() { draw(performance.now(),true); },
    react(id:number) { reaction=id; reactedAt=performance.now(); },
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
      const budget=quality==='eco'?3:quality==='ultra'?10:6;
      // Crossing the viewport budget should not swap a whole crowd between models.
      const limit=close ? next.length : Math.min(next.length, 2+Math.round(near*(budget-2)));
      // Prefer the active search results when only part of a crowded map can be fully animated.
      // A new high-ranking marker entering the overscan margin must not
      // demote a model already in view. Keep the animation budget unchanged.
      let ordered=next;
      if(next.length>limit){
        const retained=new Set(actors.map(a=>a.place.id));
        const width=canvas.clientWidth, height=canvas.clientHeight;
        const buckets:Actor[][]=Array.from({length:8},()=>[]);
        for(const a of next){
          const outside=a.x<0 || a.x>width || a.y<0 || a.y>height+a.size*.7;
          const priority=(outside?4:0)+(muted.has(a.place.id)?2:0)+(retained.has(a.place.id)?0:1);
          buckets[priority]!.push(a);
        }
        ordered=buckets.flat();
      }
      actors=ordered.slice(0,limit);
      distant=ordered.slice(limit);
      if(distant.length && !city) {
        city=overview(renderer,lights,distant[0]!);
        scene.add(city.mesh);
      }
      dirty=true;
      for(const [id,model] of models) model.root.visible=actors.some(a=>a.place.id===id);
      for(const a of actors) {
        const previous=models.get(a.place.id);
        if(previous && (previous.root.userData['king']!==(a.place.rank===1) || previous.root.userData['age']!==maturity(a.place) || previous.root.userData['score']!==a.place.score || previous.root.userData['status']!==a.place.status)) {
          previous.destroy();
          models.delete(a.place.id);
        }
        if(!models.has(a.place.id)){
          const model=figurine(costume(a.place),close,quality);
          model.root.userData['king']=a.place.rank===1;
          model.root.userData['age']=maturity(a.place);
          model.root.userData['score']=a.place.score;
          model.root.userData['status']=a.place.status;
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
      city?.destroy();
      models.forEach(m=>m.destroy());
      renderer.dispose();
    },
  };
}
