import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, linkedSignal, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import type { PlaceSummary } from '@kebabarium/shared';
import { costume, Ninja } from '../ninja/ninja';
import { StageComponent } from '../ninja/stage.component';

const CAST_MS = 1450;
const DRAG_PX = 6;

/** The place's host standing on the edge of its card: a tap gets a line and a trick, a drag turns it around. */
@Component({
  selector: 'kb-place-hero',
  imports: [Ninja, StageComponent, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
      <p class="bubble" aria-live="polite">{{ t('npc.' + line()) }}</p>
      <button type="button" class="figure" [attr.aria-label]="t('npc.talk')" (pointerdown)="begin($event)" (pointermove)="turn($event)"
        (pointerup)="drag = null" (pointercancel)="drag = null" (click)="talk()">
        <kb-stage #stage [actors]="actors()" [portrait]="true" [casting]="casting()" [yaw]="yaw()" />
        @if (stage.lightweight()) { <kb-ninja [place]="place()" [casting]="casting()" /> }
      </button>
    </ng-container>
  `,
  styles: `
    :host { display: flex; align-items: center; justify-content: flex-end; pointer-events: none; }
    .bubble { max-width: 190px; margin: 0 -6px 58px 0; padding: 10px 14px; border-radius: 20px 20px 4px; background: #fff4d8; color: #321635;
      font-size: 15px; font-weight: 700; line-height: 1.3; box-shadow: 0 6px 18px #0005; }
    .figure { position: relative; flex: none; width: var(--hero-w, 150px); height: var(--hero-h, 178px); margin-bottom: -12px; padding: 0; border: 0;
      background: none; cursor: grab; pointer-events: auto; touch-action: pan-y; }
    .figure:active { cursor: grabbing; }
    kb-ninja { display: block; height: 100%; }
    @media (prefers-reduced-motion: no-preference) {
      :host { animation: kb-hop .42s cubic-bezier(.2, 1.4, .4, 1); }
    }
    @keyframes kb-hop { from { transform: translateY(26px) scale(.86); opacity: 0; } }
  `,
})
export class PlaceHero {
  readonly place = input.required<PlaceSummary>();
  /** Stars being given right now; the character reacts to them. */
  readonly stars = input(0);
  readonly actors = computed(() => [{ place: this.place(), x: 0, y: 0, size: 0 }]);
  readonly yaw = signal(0);
  readonly casting = signal(false);
  private readonly said = linkedSignal(() => { this.place().id; return 0; });
  protected drag: { x: number; yaw: number } | null = null;
  private turned = false;
  private timer?: ReturnType<typeof setTimeout>;

  readonly line = computed(() => {
    if (this.stars()) return 'stars.' + this.stars();
    const c = costume(this.place());
    const n = this.said();
    if (c.tier === 'closed') return 'closed';
    if (n % 2) return 'skills.' + ((c.skill + (n >> 1)) % 4);
    if (n) return 'lines.' + ((c.variant + n) % 10);
    if (c.tier === 'new' || c.tier === 'zombie') return c.tier;
    if (c.king) return 'champion';
    if (c.maxed) return 'maxed';
    if (c.warrior) return c.skill === 0 ? 'ronin' : 'guard';
    return 'lines.' + c.variant;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  begin(e: PointerEvent): void {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    this.turned = false;
    this.drag = { x: e.clientX, yaw: this.yaw() };
  }

  turn(e: PointerEvent): void {
    if (!this.drag) return;
    const dx = e.clientX - this.drag.x;
    if (Math.abs(dx) > DRAG_PX) this.turned = true;
    if (this.turned) this.yaw.set(this.drag.yaw + dx * .019);
  }

  talk(): void {
    if (this.turned) { this.turned = false; return; }
    this.said.update(n => n + 1);
    if (this.casting() || this.said() % 2 === 0) return;
    this.casting.set(true);
    this.timer = setTimeout(() => this.casting.set(false), CAST_MS);
  }
}
