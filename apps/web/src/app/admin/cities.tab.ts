import { AdminJobsComponent } from './jobs.component';
import { effect,output, ChangeDetectionStrategy,Component,inject,input,signal,OnInit } from '@angular/core';
import { HttpClient,HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective,TranslocoService } from '@jsverse/transloco';
import { countryCodes, validCity, type City } from '@kebabarium/shared';
import { firstValueFrom } from 'rxjs';
import { ConfigStore } from '../core/config.store';

type Hit={id:string;name:string;address:string;lat:number;lng:number;suggested?:boolean};
@Component({
  selector:'kb-admin-cities',imports:[AdminJobsComponent,FormsModule,TranslocoDirective],
  changeDetection:ChangeDetectionStrategy.OnPush,
  templateUrl:'./cities.tab.html',
  styles:`
    :host{display:block;max-width:760px;margin:auto}
    .metric,.budget{padding:12px;background:var(--hover);border:1px solid var(--edge);border-radius:14px;text-align:left;font-size:13px;display:grid;gap:6px}
    .metric strong{font:700 22px var(--font-display);color:var(--acc2)}
    .warn{color:var(--acc2)}
    .row h2{flex:1 0 100px;overflow-wrap:anywhere}
    @media(max-width:580px){
      .metrics.grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}
      .metric{padding:9px 5px;font-size:11px;overflow-wrap:anywhere;align-content:space-between}
      .metric strong{font-size:18px}
      section{gap:10px;padding:8px 0}
    }
    fieldset{border:0;padding:0;margin:0;min-width:0}
    section{padding:16px 0;display:grid;gap:12px}
    section+section{border-top:1px solid var(--edge)}
    h2{font:650 15px/1.5 var(--font-display);margin:0}
    h2 b{color:var(--acc2);margin-right:8px}
    label,small{font-size:13px;color:var(--dim);display:grid;gap:6px;line-height:1.5}
    .field{width:100%;min-width:0;color:var(--fg)}
    .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:10px}
    .row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
    .hit{display:flex;align-items:center;border:1px solid var(--edge);border-radius:var(--radius);padding:12px;cursor:pointer}
    .hit:has(:checked){background:#ff821012;border-color:var(--acc2)}
    input[type=checkbox]{accent-color:var(--acc);width:20px;height:20px;flex:none}
    strong{color:var(--fg)}
    .chip{min-height:42px;justify-self:start}
    [role=alert]{color:var(--bad)}
  `
})
export class CitiesTab implements OnInit {
  private http=inject(HttpClient);
  private cfg=inject(ConfigStore);
  private lang=inject(TranslocoService);
  readonly city=input.required<City>();
  readonly created=output<string>();
  readonly open=output<'places'|'sync'|'hidden'|'discover'>();
  readonly creating=signal(false);
  readonly plan=signal<{total:number;hidden:number;pending:number;tiles:number;terms:string[];month:string;search:number;details:number;ratings:number;chunk:number}|null>(null);
  readonly planError=signal(false);
  private version=0;
  constructor(){
    effect(()=>{if(!this.creating())this.reload()});
  }
  reload(){
    const city=this.city().slug,version=++this.version;
    this.plan.set(null);
    this.planError.set(false);
    this.http.get<NonNullable<ReturnType<typeof this.plan>>>('/api/admin/scan-plan',{params:{city}}).subscribe({
      next:p=>{if(version===this.version&&this.city().slug===city)this.plan.set(p)},
      error:()=>{if(version===this.version)this.planError.set(true)}
    });
  }
  readonly seed=input<{country:string;city:string}|null>(null);
  private names=new Intl.DisplayNames([this.lang.getActiveLang()],{type:'region'});
  readonly countries=countryCodes.map(code=>({code,label:this.names.of(code)??code})).sort((a,b)=>a.label.localeCompare(b.label));
  name='';nameEn='';slug='';country='UA';km=8;lat:number|null=null;lng:number|null=null;
  terms='kebab, doner, shawarma';address='';
  readonly hits=signal<Hit[]|null>(null);
  readonly busy=signal(false);
  readonly error=signal('');
  readonly published=signal('');
  selected=new Set<string>();
  ngOnInit(){const seed=this.seed();if(seed){this.creating.set(true);this.name=seed.city;this.country=seed.country;}this.defaults();}
  defaults(){
    this.terms=this.country==='UA'?'шаурма, кебаб, doner, шаверма':'kebab, doner, shawarma';
    this.resetCenter();
  }
  resetCenter(){this.address='';this.lat=null;this.lng=null;this.clear();}
  clear(){this.hits.set(null);this.selected.clear();this.error.set('');}
  english(value:string){
    this.nameEn=value;
    this.slug=value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  }
  get keywords(){return [...new Set(this.terms.split(',').map(x=>x.trim()).filter(Boolean))];}
  get valid(){
    return validCity.test(this.name.trim())&&validCity.test(this.nameEn.trim())&&/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(this.slug)
      && this.lat!=null && this.lng!=null && Math.abs(this.lat)<=80 && Math.abs(this.lng)<=178 && Number.isInteger(this.km) && this.km>=1 && this.km<=25
      && this.keywords.length>0 && this.keywords.length<=8 && this.keywords.every(x=>x.length<=48);
  }
  get area(){return {lat:this.lat,lng:this.lng,km:this.km};}
  async run(action:'locate'|'preview'|'publish'){
    if(this.busy())return;
    this.error.set('');
    this.busy.set(true);
    const base='/api/admin/cities';
    try {
      if(action==='locate'){
        this.resetCenter();
        const hit=await firstValueFrom(this.http.post<Hit>(base+'/locate',{country:this.country,name:this.name}));
        this.lat=hit.lat;this.lng=hit.lng;this.address=hit.address||hit.name;
      }else if(action==='preview'){
        this.clear();
        const hits=await firstValueFrom(this.http.post<Hit[]>(base+'/preview',{...this.area,term:this.keywords[0]}));
        this.hits.set(hits);
        this.selected=new Set(hits.filter(h=>h.suggested).map(h=>h.id));
      }else{
        const places=this.hits()?.filter(h=>this.selected.has(h.id));
        if(!this.valid || !places?.length || this.lat==null || this.lng==null)return;
        const payload={...this.area,name:this.name,nameEn:this.nameEn,country:this.country,slug:this.slug,terms:this.keywords,places};
        await firstValueFrom(this.http.post(base,payload));
        this.published.set(this.slug);
        // Refresh the actual list, bypassing the short browser cache.
        const list=await firstValueFrom(this.http.get<City[]>('/api/cities',{params:{added:this.slug}}));
        if(!list.some(c=>c.slug===this.slug))throw Error('missing city');
        this.cfg.cities.set(list);
        this.created.emit(this.slug);
        this.creating.set(false);
        this.name=this.nameEn=this.slug='';
        this.defaults();
      }
    } catch(e){
      const code=e instanceof HttpErrorResponse?e.error?.error?.code:'';
      if(this.published()){this.clear();this.error.set('flow.refresh');return;}
      this.error.set(['budget_exhausted','google_not_configured','duplicate','not_found','validation_error'].includes(code)?code:'failed');
    } finally {this.busy.set(false);}
  }
}
