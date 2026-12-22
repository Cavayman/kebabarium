import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { idleCap, shifts, workers, shiftSlots } from '@kebabarium/shared';
import type { PlaceSummary, ShiftSlot, GrillUpgrade } from '@kebabarium/shared';

export interface Player extends Partial<Record<ShiftSlot | GrillUpgrade, number>> {
  tag?: string;
  badge?: string | null;
  paidAt?: number;
  serverTime?: number;
  wages?: number;
  shopCredit?: number;
  id: number;
  name: string;
  guest: number;
  cuts: number;
  revision: number;
  skin: number;
  items: { id: number; name: string; city: string; visited?:number; reviewed?:number }[];
}
export type GrillState = Partial<Record<ShiftSlot | GrillUpgrade, number>> & {
  paidAt?:number; serverTime?:number; cuts:number;
};
export function grillRate(p:GrillState){
  return ((p.auto??0)+2*(p.line??0))*(1+(p.solar??0))+3*(p.neon??0)+6*(p.lava??0);
}
export function grillPending(p:GrillState|null, now:number){
  if(!p?.paidAt) return 0;
  const from=p.paidAt, until=Math.min(now,from+idleCap);
  return workers.reduce((sum,k)=>shiftSlots(k).reduce((total,slot)=>
    total+Math.max(0,Math.min(p[slot]??0,until)-from)*(shifts[k].rate+(p.sauce??0)),sum),
    Math.max(0,until-from)*grillRate(p));
}
export const skins = ['Mochi', 'Appa', 'Chili', 'Sakura', 'Wasabi', 'Miso'];
export const unlock = [0, 0, 0, 40, 120, 300];
export function level(cuts: number) {
  return 1 + Math.floor(Math.sqrt(cuts / 10));
}
export function mascot(skin: number, cuts: number) {
  return {
    id: [118, 116, 49, 165, 48, 12][skin]!,
    name: skins[skin],
    score: cuts >= 300 ? 5 : cuts >= 120 ? 4.8 : cuts >= 40 ? 4.4 : 3.8,
    status: 'open',
  } as PlaceSummary;
}
@Injectable({ providedIn: 'root' })
export class PlayerStore {
  private http = inject(HttpClient);
  readonly player = signal<Player | null>(null);
  flushGame?: () => Promise<boolean>;
  private request = 0;
  async load() {
    const id = ++this.request;
    const data = await firstValueFrom(this.http.get<Player | null>('/api/player'));
    if (id === this.request) this.player.set(data);
  }
  async guest(name: string) {
    ++this.request;
    this.player.set(await firstValueFrom(this.http.post<Player>('/api/player/guest', { name: name.trim() })));
  }
  async refreshPassport(){
    const id=this.player()?.id;
    if(!id)return;
    const fresh=await firstValueFrom(this.http.get<Player|null>('/api/player'));
    if(fresh?.id===id)this.player.update(p=>p?.id===id?{...p,items:fresh.items}:p);
  }
  async stamp(place: number,visit=false) {
    const p = await firstValueFrom(this.http.put<Player>('/api/player/stamps/' + place, visit?{visit:true}:{}));
    this.player.update(current=>current?.id===p.id?{...current,items:p.items}:current);
  }
}
