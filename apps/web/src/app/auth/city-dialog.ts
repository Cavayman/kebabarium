import { Component, ElementRef, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { cityName, countryCodes, validCity } from '@kebabarium/shared';
import { firstValueFrom } from 'rxjs';
import { ConfigStore } from '../core/config.store';
import { ApiService } from '../core/api.service';
import { LangService } from '../core/i18n';
import { ToastService } from '../ui/toast';
import { AuthStore } from './auth.store';
import { AuthUiStore } from './auth-ui.store';

@Component({
  selector:'kb-city-dialog',
  imports:[TranslocoDirective],
  template:`
    <dialog #panel class="glass" aria-labelledby="city-title" (cancel)="$event.preventDefault(); close()">
      <form *transloco="let t" (submit)="$event.preventDefault(); submit()">
        <h2 id="city-title">{{t('expansion.title')}}</h2>
        <p>{{t(auth.me()?'expansion.hint':'expansion.guestHint')}}</p>
        <label>{{t('expansion.country')}}
          <select class="field" required (change)="country.set($any($event.target).value)">
            <option value="">—</option>
            @for (item of countries;track item.code) {<option [value]="item.code">{{item.name}}</option>}
          </select>
        </label>
        <label>{{t('expansion.city')}}
          <input class="field" autocomplete="address-level2" maxlength="80" required (input)="city.set($any($event.target).value)" />
        </label>
        @if (country() && country()!=='UA' && lang.current()!==suggested()) {
          <label><input type="checkbox" [checked]="english()" (change)="english.set($any($event.target).checked)" /> {{suggested()==='pl'?'Polski':'English'}}</label>
        }
        @if(error()){<p role="alert">{{t(error())}}</p>}
        <button class="chip acc" [disabled]="busy()">{{t(auth.me()?'expansion.send':'expansion.open')}}</button>
        <div><button type="button" class="chip" [disabled]="busy()" (click)="close()">{{t('expansion.skip')}}</button>
        @if(auth.me()){<button type="button" class="quiet" [disabled]="busy()" (click)="submit(true)">{{t('expansion.withdraw')}}</button>}</div>
      </form>
    </dialog>`,
  styles:`
    dialog {width:min(380px,94vw);padding:0;max-height:90dvh;border-radius:24px;color:var(--fg);background:#211e25f5;margin:auto}
    dialog::backdrop {background:#09081099}
    form {padding:22px;display:grid;gap:14px}
    h2,p {margin:0} h2{font:700 18px var(--font-display)} p,label,.quiet{font-size:13px;color:#e3dce3}
    .field {display:block;width:100%;margin-top:5px;font-size:16px;color-scheme:dark}
    option {background:#211e25} div {display:flex;justify-content:space-between}
    .quiet {background:none;border:0;cursor:pointer} .chip {justify-content:center;height:42px}
  `
})
export class CityDialog {
  private panel=viewChild.required<ElementRef<HTMLDialogElement>>('panel');
  private api=inject(ApiService);
  readonly auth=inject(AuthStore);
  private cfg=inject(ConfigStore);
  private ui=inject(AuthUiStore);
  private router=inject(Router);
  private toast=inject(ToastService);
  private t=inject(TranslocoService);
  readonly lang=inject(LangService);
  private names=new Intl.DisplayNames([this.lang.current()],{type:'region'});
  readonly countries=countryCodes.map(code=>({code,name:this.names.of(code)??code}))
    .sort((a,b)=>a.code==='UA'?-1:b.code==='UA'?1:a.name.localeCompare(b.name,this.lang.current()));
  readonly city=signal('');
  readonly country=signal('');
  suggested(){return this.country()==='PL'?'pl' as const:'en' as const}
  readonly english=signal(true);
  readonly busy=signal(false);
  readonly error=signal('');
  constructor(){afterNextRender(()=>this.panel().nativeElement.showModal());}
  close(){
    if(this.busy()) return;
    try{localStorage.setItem('kb.cityAsked.'+(this.auth.me()?.id??'guest'),'1');}catch{}
    this.ui.cityOpen.set(false);
  }
  async submit(remove=false){
    if(this.busy()) return;
    const country=this.country(), city=cityName(this.city());
    if(!remove && (!country || !validCity.test(city))) return this.error.set('expansion.invalid');
    this.busy.set(true);
    this.error.set('');
    try {
      const signed=!!this.auth.me();
      if(remove){
        if(!signed) return;
        await firstValueFrom(this.api.withdrawCity());
        this.toast.show(this.t.translate('expansion.removed'));
      } else {
        const slug=signed ? (await firstValueFrom(this.api.requestCity(country,city))).slug :
          this.cfg.cities().find(c=>(c.country??'UA')===country && [c.slug,c.name,c.nameEn].some(n=>n?.toLowerCase()===city.toLowerCase()))?.slug;
        await this.router.navigate(['/',slug || 'lviv']);
        if(!slug) this.toast.show(this.t.translate(signed?'expansion.votedFallback':'expansion.fallback',{city}));
      }
      if(!remove && country!=='UA' && this.english() && this.lang.current()!==this.suggested()){
        this.lang.set(this.suggested());
        if(signed) void this.auth.update({lang:this.suggested()}).catch(()=>this.toast.show(this.t.translate('review.errNetwork')));
      }
    } catch {this.error.set('review.errNetwork');return;}
    finally {this.busy.set(false);}
    this.close();
  }
}
