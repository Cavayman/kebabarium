import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { Graphics, modes } from './graphics';

@Component({
  selector:'kb-graphics',
  imports:[TranslocoDirective],
  changeDetection:ChangeDetectionStrategy.OnPush,
  host:{'(document:keydown.escape)':'open.set(false)'},
  template:`
    <ng-container *transloco="let t">
      @if (g.monitor()) { <span class="rate glass">{{ t('graphics.ninjas') }} · {{ g.rates().ninjas }} FPS</span> }
      @if(open()) {
        <section class="glass">
          <strong>{{ t('graphics.title') }}</strong>
          <div class="choices">
            @for (q of modes; track q) {
              <button type="button" [attr.aria-pressed]="g.quality()===q" (click)="g.select(q)">{{t('graphics.'+q)}}</button>
            }
          </div>
          <label class="meter"><input type="checkbox" [checked]="g.automatic()"
            (change)="g.select(g.automatic() ? g.quality() : 'auto')">{{t('graphics.automatic')}}</label>
          <label>{{t('graphics.magic')}} <b>{{g.magic()}}%</b>
            <input type="range" min="0" max="100" step="5" [value]="g.magic()" (input)="g.setMagic(+$any($event.target).value)" (change)="g.save()">
          </label>
          <label class="meter"><input type="checkbox" [checked]="g.monitor()" (change)="g.monitor.set(!g.monitor())">{{t('graphics.meter')}}</label>
          @if(g.monitor()) {
            <div class="stats">
              <span>{{t('graphics.browser')}} <b>{{g.rates().browser}}</b></span>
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
    :host { position:absolute; top:96px; right:24px; z-index:7; font-size:14px; font-variant-numeric:tabular-nums }
    @media(max-width:800px) { :host { top:72px; right:10px } }
    .rate { display:block; padding:6px 12px; border-radius:16px }
    button { font:inherit; font-weight:750; color:inherit; background:transparent; border:none; padding:9px; border-radius:16px; cursor:pointer }
    b { color:var(--acc) }
    section.glass { position:absolute; right:0; top:0; width:min(300px,calc(100vw - 24px)); max-height:calc(100dvh - 144px); overflow:auto; padding:16px; border-radius:21px; background:var(--solid) }
    strong { font-size:16px }
    .choices,.stats { display:flex; gap:4px; margin:14px 0; background:#ffffff0f; border-radius:19px; padding:3px }
    .choices button,.stats span { flex:1; text-align:center; white-space:nowrap }
    [aria-pressed=true],.done { background:var(--acc); color:var(--accent-ink) }
    label b { float:right }
    input { accent-color:var(--acc) }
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
  readonly open=this.g.panelOpen;
  constructor(){
    effect(cleanup=>{
      const stop = this.g.watchFrames();
      if (stop) cleanup(stop);
    });
  }
}
