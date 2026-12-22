import { HttpClient } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthStore } from '../auth/auth.store';
import { PlayerStore, grillPending, skins, type GrillState } from '../groups/player';

type Peer = {id:number; cuts:number; nick:string|null; skin:number};
type Snapshot = {
  id:number; game:GrillState|null; rooms:{room:string;ids:number[]}[]; peers:Peer[];
};
type History = {seen:Record<string,number>; behind:number[]; passed:number[]};
function read(id:number):History{
  try{
    const value=JSON.parse(localStorage.getItem('kb.activity.'+id)??'null');
    if(value?.seen && typeof value.seen==='object' && Array.isArray(value.behind) && Array.isArray(value.passed))return value;
  }catch{}
  return {seen:{},behind:[],passed:[]};
}
export function comparePeers(mine:number, peers:Peer[], previous:Pick<History,'behind'|'passed'>){
  const candidates=new Set([...previous.behind,...previous.passed]);
  return {
    behind:peers.filter(p=>p.cuts<=mine).map(p=>p.id),
    passed:peers.filter(p=>p.cuts>mine && candidates.has(p.id)).map(p=>p.id)
  };
}

@Injectable({providedIn:'root'})
export class LauncherActivity {
  private http=inject(HttpClient);
  private auth=inject(AuthStore);
  private player=inject(PlayerStore).player;
  private identity=computed(()=>this.auth.me()?.id ?? (this.player()?.guest?this.player()!.id:null));
  private snapshot=signal<Snapshot|null>(null);
  private history=signal<History>({seen:{},behind:[],passed:[]});
  private historyId?:number;
  private next=0;
  private owner?:number|null;
  private busy=false;
  private clock=signal(0);
  private received=0;
  private local=signal<{game:GrillState;id:number;at:number}|null>(null);
  constructor(){
    effect(()=>{
      const p=this.player();
      this.local.set(p?{id:p.id,game:p,at:Date.now()}:null);
    });
  }
  private current=computed(()=>{
    const data=this.snapshot();
    return data && (this.identity()===this.owner || this.identity()===data.id)?data:null;
  });
  private game=computed(()=>{
    const data=this.current(), local=this.local();
    if(!data)return null;
    if(local?.id===data.id && (local.game.serverTime??0)>(data.game?.serverTime??0))return local;
    return data.game?{game:data.game,at:this.received}:null;
  });
  readonly income=computed(()=>{
    const state=this.game();
    if(!state?.game.serverTime)return 0;
    const elapsed=Math.max(0,Math.floor((this.clock()-state.at)/1000));
    return grillPending(state.game,state.game.serverTime+elapsed);
  });
  readonly counts=computed(()=>{
    const seen=this.history().seen;
    return new Map((this.current()?.rooms??[]).map(r=>
      [r.room,r.ids.filter(id=>id>(seen[r.room]??Infinity)).length]));
  });
  readonly unread=computed(()=>Array.from(this.counts().values()).reduce((a,b)=>a+b,0));
  readonly overtaker=computed(()=>{
    const data=this.current();
    const passed=new Set(this.history().passed);
    const rival=data?.peers.find(p=>passed.has(p.id) && p.cuts>(this.game()?.game.cuts??0));
    return rival ? rival.nick || skins[rival.skin] || '★' : '';
  });
  private getHistory(id:number){
    if(this.historyId!==id){
      this.historyId=id;
      this.history.set(read(id));
    }
    return this.history();
  }
  private save(id:number,h:History){
    this.historyId=id;
    this.history.set(h);
    try{localStorage.setItem('kb.activity.'+id,JSON.stringify(h));}catch{}
  }
  seen(id:number,room:string,last:number){
    const h=this.getHistory(id);
    if(last>(h.seen[room]??0))this.save(id,{...h,seen:{...h.seen,[room]:last}});
  }
  acknowledge(){
    const data=this.current();
    if(data)this.save(data.id,{...this.getHistory(data.id),passed:[]});
  }
  async tick(){
    if(document.hidden)return;
    const now=Date.now(), owner=this.identity();
    this.clock.set(now);
    if(this.busy)return;
    if(this.owner!==owner){
      if(owner==null || this.snapshot()?.id!==owner){
        this.snapshot.set(null);
        this.next=0;
      }
      this.owner=owner;
    }
    if(now<this.next)return;
    this.next=now+120_000;
    this.busy=true;
    try{
      const data=await firstValueFrom(this.http.get<Snapshot|null>('/api/player/launcher'));
      if(this.identity()!==owner)return;
      if(!data || (owner!=null && data.id!==owner)){
        // An anonymous visitor has no widgets. Login or guest creation changes identity.
        if(!data && owner===null)this.next=Infinity;
        this.snapshot.set(null);
        return;
      }
      const h=this.getHistory(data.id);
      const seen:Record<string,number>={};
      for(const r of data.rooms)seen[r.room]=h.seen[r.room]??Math.max(0,...r.ids);
      this.save(data.id,{seen,...comparePeers(data.game?.cuts??0,data.peers,h)});
      this.received=Date.now();
      this.snapshot.set(data);
    }catch{
      this.snapshot.set(null);
    }finally{this.busy=false;}
  }
}
