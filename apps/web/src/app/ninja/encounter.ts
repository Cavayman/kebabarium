import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import type { PlaceSummary } from '@kebabarium/shared';
import { costume, Ninja } from './ninja';
import { StageComponent } from './stage.component';
import { Graphics } from './graphics';

@Component({
  selector: 'kb-encounter',
  imports: [Ninja, StageComponent, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './encounter.scss',
  template: `
    <dialog #scene [attr.aria-label]="place().name" [style.--accent]="look().color"
      [style.--glow]="look().light" (cancel)="closed.emit()" (click)="backdrop($event)">
      <div class="stage" *transloco="let t">
        <button class="exit" type="button" (click)="closed.emit()" [attr.aria-label]="t('layout.close')">×</button>
        <div class="art" #art (pointerdown)="begin($event)" (pointermove)="rotate($event)"
          (pointerup)="drag=null" (pointercancel)="drag=null">
          <div class="seal"></div>
          @if (graphics.monitor()) { <span class="fps">{{graphics.rates().portrait}} FPS</span> }
          <kb-stage [actors]="actors()" [portrait]="true" [casting]="casting()" [yaw]="yaw()" (active)="ready.set($event)" />
          @if (!ready()) { <kb-ninja [place]="place()" [casting]="casting()" /> }
          @if (ready()) {
            <button class="turn" [attr.aria-label]="t('npc.turn')" (click)="yaw.update(halfTurn)">⟳</button>
          }
        </div>
        <section>
          <div class="rank">✦ &nbsp; № {{ place().rank }} &nbsp; / &nbsp; {{ place().name }}</div>
          <h2>{{ t('npc.names.' + look().variant) }} <small>★ {{ place().score?.toFixed(1) }}</small></h2>
          <p aria-live="polite">{{ t('npc.' + (reply() === 'lines' ? 'lines.' + look().variant : reply() + '.' + look().skill)) }}</p>
          <button class="main" type="button" (click)="details.emit()">❖ &nbsp; {{ t('npc.details') }}</button>
          <button type="button" (click)="cast()">✧ &nbsp; {{ t('npc.cast') }}</button>
          <button type="button" (click)="rate.emit()">★ &nbsp; {{ t('npc.rate') }}</button>
          @if (reply() === 'answers') {
            <button type="button" (click)="reply.set('lines')">↩ &nbsp; {{ t('npc.talk') }}</button>
          } @else {
            <button type="button" (click)="reply.set('answers')">♡ &nbsp; {{ t('npc.flirt') }}</button>
          }
        </section>
      </div>
    </dialog>
  `,
})
export class Encounter {
  readonly graphics = inject(Graphics);
  readonly place = input.required<PlaceSummary>();
  readonly origin = input<{ x:number; y:number } | null>(null);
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
  readonly details = output<void>();
  readonly rate = output<void>();
  readonly reply = signal<'lines' | 'skills' | 'answers'>('lines');
  readonly casting = signal(false);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('scene');
  private readonly art = viewChild<ElementRef<HTMLElement>>('art');
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    afterNextRender(() => {
      this.dialog().nativeElement.showModal();
      const art = this.art()?.nativeElement;
      const origin = this.origin();
      if (!art || !origin || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const rect = art.getBoundingClientRect();
      const x = origin.x - rect.x - rect.width / 2;
      const y = origin.y - rect.y - rect.height / 2;
      art.animate([{transform:`translate(${x}px,${y}px) scale(.12)`}, {transform:'none'}],
        {duration:480, easing:'cubic-bezier(.18,.82,.24,1)'});
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  backdrop(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) this.closed.emit();
  }

  cast(): void {
    if (this.casting()) return;
    this.reply.set('skills');
    this.casting.set(true);
    this.timer = setTimeout(() => this.casting.set(false), 1450);
  }
}
