import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import type { PlaceSummary } from '@kebabarium/shared';
import { LauncherActivity } from './launcher-activity';
import { level, PlayerStore } from '../groups/player';
import { AuthStore } from '../auth/auth.store';
import { IconComponent, type IconName } from '../ui/icon.component';

const apps = [
  ['cook','spit','pink'], ['hero','gem','violet'], ['book','book','mint'], ['friends','trophy','gold'],
  ['groups','users','blue'], ['plans','calendar','pink'], ['debts','wallet','mint'], ['board','board','gold'],
  ['near','nav','gold'], ['slots','dice','violet'], ['lb','star','gold'], ['dash','chart','mint'],
  ['chat','chat','blue'], ['feed','board','violet'], ['review','pen','pink'], ['race','trophy','blue'],
  ['city','pin','mint'], ['graphics','cube','violet'], ['profile','user','blue'], ['privacy','shield','gold']
] as const satisfies readonly (readonly [string,IconName,string])[];
export type Destination = (typeof apps)[number][0];
const key='kb.launcher.pins.v1';
function readPins():Destination[]{
  try {
    const ids:unknown=JSON.parse(localStorage.getItem(key)??'[]');
    if(Array.isArray(ids)) return [...new Set(ids)].filter((id):id is Destination=>apps.some(item=>item[0]===id)).slice(0,3);
  }catch{}
  return [];
}

@Component({
  selector:'kb-launcher',
  changeDetection:ChangeDetectionStrategy.OnPush,
  imports:[TranslocoDirective,IconComponent],
  templateUrl:'./launcher.html',
  styleUrl:'./launcher.scss'
})
export class Launcher {
  readonly places=input.required<PlaceSummary[]>();
  readonly city=input.required<string>();
  readonly hidePins=input(false);
  readonly launch=output<Destination>();
  readonly pick=output<number>();
  readonly player=inject(PlayerStore).player;
  readonly auth=inject(AuthStore);
  readonly level=level;
  readonly pins=signal(readPins());
  readonly pinned=computed(()=>this.pins().map(id=>apps.find(item=>item[0]===id)!));
  readonly initialized=signal(false);
  readonly visible=signal(false);
  readonly activity=inject(LauncherActivity);
  private compact=new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1});
  readonly amount=computed(()=>this.compact.format(this.activity.income()));
  constructor(){
    effect(clean=>{
      if(!this.visible())return;
      const update=()=>{if(this.dialog().nativeElement.open)void this.activity.tick();};
      update();
      const timer=setInterval(update,1000);
      document.addEventListener('visibilitychange',update);
      clean(()=>{
        clearInterval(timer);
        document.removeEventListener('visibilitychange',update);
      });
    });
  }
  readonly editing=signal(false);
  readonly query=signal('');
  readonly apps=apps;
  readonly expanded=signal(false);
  readonly shortcuts=(['near','lb','feed','cook','groups','friends'] as const)
    .map(id=>apps.find(item=>item[0]===id)!);
  toggleDirectory(){
    this.editing.set(false);
    this.expanded.update(value=>!value);
    this.dialog().nativeElement.scrollTop=0;
  }
  readonly results=computed(()=>{
    const words=this.query().trim().toLowerCase().split(/\s+/);
    return this.places().filter(p=>{
      const text=[p.name,p.address,p.district].join(' ').toLowerCase();
      return words.every(word=>text.includes(word));
    });
  });
  readonly dialog=viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  first(){
    const place=this.query().trim() && this.results()[0];
    if(place){
      this.dialog().nativeElement.close();
      this.pick.emit(place.id);
    }
  }
  show(){
    this.initialized.set(true);
    this.expanded.set(false);
    this.dialog().nativeElement.scrollTop=0;
    this.query.set('');
    this.editing.set(false);
    this.dialog().nativeElement.showModal();
    this.visible.set(true);
  }
  choose(id:Destination){
    if(this.editing()){
      const prev=this.pins();
      const next=prev.includes(id)?prev.filter(x=>x!==id):[...prev,id].slice(0,3);
      this.pins.set(next);
      try{localStorage.setItem(key,JSON.stringify(next));}catch{}
      return;
    }
    this.dialog().nativeElement.close();
    this.open(id);
  }
  open(id:Destination){
    if(id==='friends')this.activity.acknowledge();
    this.launch.emit(id);
  }
}
