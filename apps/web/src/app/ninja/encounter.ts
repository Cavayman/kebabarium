import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import type { PlaceSummary } from '@kebabarium/shared';
import { costume, nickname, Ninja } from './ninja';
import { StageComponent } from './stage.component';
import { Graphics } from './graphics';
import { routeUrl, shortAddress } from '@kebabarium/shared';
import { PlaceCardComponent } from '../place/place-card.component';

@Component({
  selector: 'kb-encounter',
  imports: [Ninja, StageComponent, TranslocoDirective, PlaceCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './encounter.scss',
  template: `
    <dialog #scene [attr.aria-label]="place().name" [style.--accent]="look().color"
      [style.--glow]="look().light" [class.leaving]="leaving()" (cancel)="$event.preventDefault(); reviews() ? toggleReviews() : leave()" (click)="backdrop($event)">
      <div class="stage" [class.reading]="reviews()" *transloco="let t">
        <button class="exit" type="button" (click)="leave()" [attr.aria-label]="t('layout.close')">×</button>
        <div class="art" #art (pointerdown)="begin($event)" (pointermove)="rotate($event)"
          (pointerup)="drag=null" (pointercancel)="drag=null">

          @if (graphics.monitor()) { <span class="fps">{{graphics.rates().portrait}} FPS</span> }
          <kb-stage #portraitStage [actors]="actors()" [portrait]="true" [casting]="casting()" [yaw]="yaw()" (active)="ready.set($event)" />
          @if (portraitStage.lightweight()) { <kb-ninja [place]="place()" [casting]="casting()" /> }
          @if (ready()) {
            <button class="turn" [attr.aria-label]="t('npc.turn')" (click)="yaw.update(halfTurn)">⟳</button>
          }
        </div>
        @if (reviews()) {
          <section class="panel">
            <button #toggle class="return" type="button" (click)="toggleReviews()">
              ← &nbsp; {{ t('groups.back') }} · {{ nickname(place(),t('npc.language')!=='uk') }}
            </button>
            <kb-place-card [embedded]="true" [placeId]="place().id" [city]="city()" [champion]="champion()" (pick)="pick.emit($event)" (rate)="leave('rate')" />
          </section>
        } @else {
        <section>
          <div class="rank">✦ @if (place().rank) { № {{ place().rank }} &nbsp; / &nbsp; } {{ place().name }}</div>
          <h2>{{ nickname(place(),t('npc.language')!=='uk') }} <small>★ {{ place().score?.toFixed(1) ?? '—' }}</small></h2>
          <small>{{t('npc.age.'+look().age)}} · {{t('npc.reviews')}} · {{place().reviewCount ?? 0}}</small>
          <div class="where">
            @if (street(); as line) { <span>{{ line }}</span> }
            <b [class.warn]="place().status !== 'open'">● {{ t(status()) }}</b>
          </div>
          @if (place().status !== 'dead') {
            <div class="act">
              <a class="go" [href]="routeUrl(place())" target="_blank" rel="noopener noreferrer">➤ &nbsp; {{ t('card.route') }}</a>
              <button type="button" (click)="leave('rate')">★ &nbsp; {{ t('card.rate') }}</button>
            </div>
          }
          <p aria-live="polite">{{ t('npc.' + line()) }}</p>
          <button #toggle class="main" type="button" (click)="toggleReviews()">❖ &nbsp; {{ t('npc.details') }}</button>
          <button class="flip" type="button" (click)="cast()">✧ &nbsp; {{ t('npc.cast') }}</button>
          @if(skylineEnabled()){
            <button type="button" (click)="leave('skyline')">⌂ &nbsp; {{t('npc.skyline')}}</button>
          }
          @if (reply() === 'answers') {
            <button type="button" (click)="reply.set('lines')">↩ &nbsp; {{ t('npc.talk') }}</button>
          } @else if (look().tier!=='closed' && look().tier!=='new') {
            <button type="button" (click)="reply.set('answers')">✦ &nbsp; {{ t('npc.'+action()) }}</button>
          }
        </section>
        }
      </div>
    </dialog>
  `,
})
export class Encounter {
  readonly graphics = inject(Graphics);
  readonly place = input.required<PlaceSummary>();
  readonly origin = input<{ x:number; y:number; height:number } | null>(null);
  readonly leaving = signal(false);
  private motion?:Animation;
  readonly look = computed(() => costume(this.place()));
  readonly actors = computed(()=>[{place:this.place(), x:0,y:0,size:0}]);
  readonly ready = signal(false);
  readonly yaw = signal(0);
  readonly halfTurn = (angle:number) => angle + Math.PI;
  drag: {x:number; yaw:number} | null = null;

  begin(e:PointerEvent):void {
    if (!this.ready() || e.target instanceof HTMLButtonElement) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    this.drag={x:e.clientX,yaw:this.yaw()};
  }
  rotate(e:PointerEvent):void {
    if(this.drag) this.yaw.set(this.drag.yaw+(e.clientX-this.drag.x)*.019);
  }
  readonly closed = output<void>();
  readonly city = input('lviv');
  readonly champion = input(false);
  readonly reviews = signal(false);
  private readonly toggle = viewChild<ElementRef<HTMLButtonElement>>('toggle');

  toggleReviews() {
    if (this.leaving()) return;
    this.reviews.update(open => !open);
    requestAnimationFrame(() => this.toggle()?.nativeElement.focus({preventScroll:true}));
  }
  readonly skylineEnabled=input(false);
  readonly skyline=output<void>();
  readonly rate = output<void>();
  /** Another place chosen inside the card. */
  readonly pick = output<number>();
  readonly reply = signal<'lines' | 'skills' | 'answers'>('lines');
  readonly nickname=nickname;
  readonly routeUrl=routeUrl;
  readonly street=computed(()=>shortAddress(this.place().address));
  readonly status=computed(()=>{
    const s=this.place().status;
    return s==='open'?'card.open':s==='closed_temp'?'card.closedTemp':'card.dead';
  });
  readonly action=computed(()=>{
    const c=this.look();
    return c.tier==='zombie'?'feed':c.tier==='elite'?'challenge':c.warrior?'train':'recipe';
  });
  readonly line = computed(()=>{
    const c=this.look();
    if(this.reply()==='skills') return 'skills.'+c.skill;
    if(c.tier==='closed' || c.tier==='new') return c.tier;
    if(this.reply()==='answers') return this.action()==='recipe'?'answers.'+c.variant%4:this.action()+'Reply';
    if(c.tier==='zombie') return 'zombie';
    if(c.tier==='elite') return c.maxed?'maxed':'champion';
    if(c.warrior) return c.skill===0?'ronin':'guard';
    return 'lines.'+c.variant;
  });
  readonly casting = signal(false);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('scene');
  private readonly art = viewChild<ElementRef<HTMLElement>>('art');
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    afterNextRender(() => {
      this.dialog().nativeElement.showModal();
      const art = this.art()?.nativeElement;
      if (!art?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      this.motion=art.animate([{transform:this.markerTransform(art)}, {transform:'none'}],
        {duration:480, easing:'cubic-bezier(.18,.82,.24,1)'});
    });
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      this.motion?.cancel();
    });
  }

  private markerTransform(art:HTMLElement) {
    const o=this.origin();
    if (!o || o.x<0 || o.x>innerWidth || o.y<0 || o.y>innerHeight) return 'scale(.22)';
    const rect=art.getBoundingClientRect();
    const scale=Math.min(.62,Math.max(.06,o.height/Math.max(1,rect.height)));
    return `translate(${o.x-rect.x-rect.width/2}px,${o.y-rect.y-rect.height/2}px) scale(${scale})`;
  }

  leave(action:'closed'|'rate'|'skyline'='closed') {
    if (this.leaving()) return;
    this.leaving.set(true);
    const art=this.art()?.nativeElement;
    if (!art?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return this[action].emit();
    const from=getComputedStyle(art).transform;
    this.motion?.cancel();
    this.motion=art.animate([{transform:from},{transform:this.markerTransform(art)}],
      {duration:340,easing:'cubic-bezier(.42,0,.25,1)',fill:'forwards'});
    this.motion.onfinish=()=>this[action].emit();
  }

  backdrop(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) this.leave();
  }

  cast(): void {
    if (this.casting()) return;
    this.reply.set('skills');
    this.casting.set(true);
    this.timer = setTimeout(() => this.casting.set(false), 1450);
  }
}
