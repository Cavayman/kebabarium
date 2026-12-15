import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { Graphics, modes } from './graphics';

@Component({
  selector:'kb-graphics',
  imports:[TranslocoDirective],
  changeDetection:ChangeDetectionStrategy.OnPush,
  host:{'(document:keydown.escape)':'open.set(false)'},
  template:`
    <ng-container *transloco="let t">
      <button class="glass toggle" type="button" (click)="open.set(!open())" [attr.aria-expanded]="open()" [attr.aria-label]="t('graphics.title')">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M2 7h5m5 0h10M2 17h10m5 0h5"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/>
        </svg>
        @if (g.monitor()) { {{ t(g.rates().ninjas ? 'graphics.ninjas' : 'graphics.cats') }} · {{ g.rates().ninjas || g.rates().wraps }} FPS } @else { 3D }
      </button>
      @if(open()) {
        <section class="glass">
          <strong>{{ t('graphics.title') }}</strong>
          <div class="choices">
            @for (q of modes; track q) {
              <button type="button" [attr.aria-pressed]="g.quality()===q" (click)="g.quality.set(q); g.save()">{{t('graphics.'+q)}}</button>
            }
          </div>
          <label>{{t('graphics.magic')}} <b>{{g.magic()}}%</b>
            <input type="range" min="0" max="100" step="5" [value]="g.magic()" (input)="g.setMagic(+$any($event.target).value)" (change)="g.save()">
          </label>
          <label class="meter"><input type="checkbox" [checked]="g.monitor()" (change)="g.monitor.set(!g.monitor())">{{t('graphics.meter')}}</label>
          @if(g.monitor()) {
            <div class="stats">
              <span>{{t('graphics.browser')}} <b>{{g.rates().browser}}</b></span>
              <span>{{t('graphics.cats')}} <b>{{g.rates().wraps}}</b></span>
              <span>{{t('graphics.ninjas')}} <b>{{g.rates().ninjas}}</b></span>
            </div>
            <small>{{t('graphics.hint')}}</small>
          }
          <button class="done" type="button" (click)="open.set(false)">{{t('graphics.done')}}</button>
        </section>
      }
    </ng-container>
  `,
  styles:`
    :host { position:absolute; top:72px; left:12px; z-index:7; font-size:13px; font-variant-numeric:tabular-nums }
    @media(min-width:801px) and (max-width:1119px) { :host { left:320px } }
    @media(min-width:1120px) { :host { top:16px } }
    button { font:inherit; font-weight:750; color:inherit; background:transparent; border:none; padding:9px; border-radius:16px; cursor:pointer }
    button.toggle { display:flex; gap:6px; align-items:center; min-height:38px; padding:8px 13px; background:#16161dcc; border:1px solid #ffffff36 }
    svg,b { color:#ffb751 }
    section.glass { position:absolute; top:44px; width:min(300px,calc(100vw - 24px)); max-height:calc(100dvh - 144px); overflow:auto; padding:16px; border-radius:21px; background:#15151be8; border:1px solid #ffffff30 }
    strong { font-size:16px }
    .choices,.stats { display:flex; gap:4px; margin:14px 0; background:#ffffff0f; border-radius:19px; padding:3px }
    .choices button,.stats span { flex:1; text-align:center; white-space:nowrap }
    [aria-pressed=true],.done { background:#ffad43; color:#201409 }
    label b { float:right }
    input { accent-color:#ff9726 }
    input[type=range] { width:100%; height:32px; margin:3px 0 9px }
    .meter { display:flex; align-items:center; gap:7px; cursor:pointer }
    .meter input { width:18px; height:18px }
    .stats { padding:10px 0; margin:10px 0 5px; font-size:11px }
    .stats b { display:block; font-size:17px }
    small { color:#d1cdd8 }
    .done { width:100%; margin-top:14px }
  `,
})
export class GraphicsPanel {
  readonly g=inject(Graphics);
  readonly modes=modes;
  readonly open=signal(false);
  constructor(){
    effect(cleanup=>{
      if(!this.g.monitor()) return;
      let start=performance.now(), n=0, previous={...this.g.frames}, frame=0;
      const reset=()=>{start=performance.now(); n=0; previous={...this.g.frames};};
      const sample=(now:number)=>{
        n++;
        if(now-start>=1000){
          const rate=(count:number)=>Math.round(count*1000/(now-start));
          const f=this.g.frames;
          this.g.rates.set({browser:rate(n),wraps:rate(f.wraps-previous.wraps),
            ninjas:rate(f.ninjas-previous.ninjas),portrait:rate(f.portrait-previous.portrait)});
          reset();
          start=now;
        }
        frame=requestAnimationFrame(sample);
      };
      document.addEventListener('visibilitychange',reset);
      frame=requestAnimationFrame(sample);
      cleanup(()=>{cancelAnimationFrame(frame); document.removeEventListener('visibilitychange',reset);});
    });
  }
}
