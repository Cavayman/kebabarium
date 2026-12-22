import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

@Component({
  selector:'kb-first-tip',imports:[TranslocoDirective],changeDetection:ChangeDetectionStrategy.OnPush,
  template:`<ng-container *transloco="let t">
    @if(visible()){
      <aside class="glass">
        <b aria-hidden="true">{{kind()==='map'?'🌯':kind()==='grill'?'🔥':'↗'}}</b>
        <span>{{t('tips.'+kind())}}</span>
        <button type="button" class="mini" [attr.aria-label]="t('apps.close')" (click)="close()">×</button>
      </aside>
    }
  </ng-container>`,
  styles:`
    :host{display:block}
    :host(:empty){display:none}
    aside{display:flex;align-items:center;gap:9px;border-radius:var(--radius-sm);padding:6px 6px 6px 12px;
      background:var(--glass-strong);font:650 12px/1.45 var(--font-body);color:var(--fg);text-align:left}
    b{font-size:18px;color:var(--acc2)}
    span{flex:1}
    button{width:34px;height:34px;font-size:18px}
    @media(prefers-reduced-motion:no-preference){aside{animation:appear .24s ease-out}@keyframes appear{from{transform:translateY(4px);opacity:0}}}
  `
})
export class FirstTip implements OnInit {
  readonly kind=input.required<'map'|'grill'|'friends'>();
  readonly visible=signal(false);
  private life=inject(DestroyRef);
  close(){this.visible.set(false);}
  ngOnInit(){
    const key='kb.tip.1.'+this.kind();
    try{if(localStorage.getItem(key))return;}catch{}
    const show=()=>{
      this.visible.set(true);
      try{localStorage.setItem(key,'1');}catch{}
      if(this.kind()==='map'){
        const timer=setTimeout(()=>this.close(),10000);
        const hide=()=>this.close();
        document.addEventListener('pointerdown',hide,{once:true});
        document.addEventListener('wheel',hide,{once:true,passive:true});
        this.life.onDestroy(()=>{
          clearTimeout(timer);
          document.removeEventListener('pointerdown',hide);
          document.removeEventListener('wheel',hide);
        });
      }
    };
    if(this.kind()==='map'){
      const delay=setTimeout(show,650);
      this.life.onDestroy(()=>clearTimeout(delay));
    }else show();
  }
}
