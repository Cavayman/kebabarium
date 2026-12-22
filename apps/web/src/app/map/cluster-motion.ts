import type { Actor } from '../ninja/stage.component';

type Group = Actor & { ids:number[]; preview:Actor[] };
type Slot = { lead:number; x:number; y:number; size:number };
type Transition = { from:Slot; start:number };
type Point = { x:number; y:number };

// Store offsets in marker widths, relative to a geographic anchor. Interpolating
// absolute screen coordinates would make the whole crowd lag behind the map.
export class ClusterMotion {
  private slots = new Map<number,Slot>();
  private moving = new Map<number,Transition>();
  private targets:Actor[] = [];
  private sources = new Map<number,Point>();
  private width = 1;

  get active() { return this.moving.size > 0; }

  layout(groups:Group[], project:(id:number)=>Point|undefined, now:number) {
    const slots = new Map<number,Slot>();
    const moving = new Map<number,Transition>();
    const targets:Actor[] = [];
    this.sources.clear();
    this.width = groups[0]?.size ?? 1;
    for (const group of groups) {
      const lead = group.place.id;
      const visible = group.preview.length ? group.preview : [group];
      for (const a of visible) {
        slots.set(a.place.id, {lead, x:(a.x-group.x)/group.size, y:(a.y-group.y)/group.size, size:a.size/group.size});
        targets.push(a);
      }
      for (const id of group.ids) {
        if (!slots.has(id)) slots.set(id, {lead,x:0,y:0,size:0});
      }
    }
    for (const [id, slot] of slots) {
      const old = this.slots.get(id);
      if (!old) continue;
      let tween = this.moving.get(id);
      if (old.lead!==slot.lead || Math.abs(old.x-slot.x)>.04 || Math.abs(old.y-slot.y)>.04 || Math.abs(old.size-slot.size)>.01) {
        const pos = project(old.lead);
        if (!pos) continue;
        // A second split can interrupt a merge during fast wheel gestures.
        const from = tween ? this.blend(old, pos, tween, project(tween.from.lead), now) : old;
        if (from.size || slot.size) tween = {from,start:now};
      }
      if (!tween || now-tween.start>=200) continue;
      const source=project(tween.from.lead);
      if (!source) continue;
      if (!slot.size) {
        const previous = this.targets.find(a=>a.place.id===id);
        const end=project(slot.lead);
        if (!previous || !end) continue;
        targets.push({place:previous.place,x:end.x,y:end.y,size:0});
      }
      moving.set(id,tween);
      this.sources.set(id,source);
    }
    this.slots=slots;
    this.targets=targets;
    this.moving=moving;
    return this.sample(now);
  }

  private blend(slot:Slot, pos:Point, t:Transition, source:Point|undefined, now:number):Slot {
    if (!source) return slot;
    const u=Math.max(0,1-(now-t.start)/200);
    const k=u*u*(3-2*u);
    return {
      lead:slot.lead,
      x:slot.x+k*(t.from.x-slot.x+(source.x-pos.x)/this.width),
      y:slot.y+k*(t.from.y-slot.y+(source.y-pos.y)/this.width),
      size:slot.size+k*(t.from.size-slot.size),
    };
  }

  sample(now:number):Actor[] {
    const out:Actor[]=[];
    for (const a of this.targets) {
      const id=a.place.id, tween=this.moving.get(id);
      if (!tween || now-tween.start>=200) {
        if (tween) this.moving.delete(id);
        if (a.size) out.push(a);
        continue;
      }
      const slot=this.slots.get(id)!;
      const pos={x:a.x-slot.x*this.width,y:a.y-slot.y*this.width};
      const s=this.blend(slot,pos,tween,this.sources.get(id),now);
      if (s.size>.01) out.push({place:a.place,x:pos.x+s.x*this.width,y:pos.y+s.y*this.width,size:s.size*this.width});
    }
    return out;
  }
}
