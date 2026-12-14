import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { LayoutStore, type PanelId } from '../state/layout.store';
import { IconComponent } from '../ui/icon.component';

/** Nearby is the primary action between the collapsed panels on phones. */
@Component({
  selector: 'kb-dock',
  imports: [IconComponent, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
      @if (pills().length) {
        <div class="pills">
          @for (id of pills(); track id) {
            <button type="button" class="chip glass" (click)="layout.open(id)">
              @switch (id) {
                @case ('lb') { <kb-icon name="trophy" [size]="15" />{{ t('lb.short') }} }
                @case ('chat') { <kb-icon name="users" [size]="15" />{{ t('chat.title') }} }
                @default { <kb-icon name="chat" [size]="15" />{{ t('feed.title') }}<i class="dot"></i> }
              }
            </button>
          }
        </div>
      }
      @if (showSlots()) {
        <button class="dice glass" type="button" (click)="slots.emit()" [title]="t('slots.title')" [attr.aria-label]="t('slots.title')">
          <kb-icon name="dice" [size]="21" />
        </button>
      }
      <button type="button" class="fab" (click)="near.emit($event.shiftKey)" [title]="t('near.manual')">
        <kb-icon name="nav" [size]="18" />{{ t('nav.near') }}
      </button>
    </ng-container>
  `,
  styles: `
    :host { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); z-index: 6; display: flex; flex-direction: column; align-items: center; gap: 10px; }
    .dice { position: absolute; left: calc(50% + 76px); bottom: 0; width: 50px; height: 50px; color: var(--acc2); display: grid; place-items: center; border-radius: 50%; cursor: pointer; }
    .dice:hover { color: white; transform: rotate(-12deg); }
    .pills { display: flex; gap: 8px; }
    .pills .chip { border: 1px solid var(--edge); }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--ok); font-style: normal; }
    .fab { display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 50px; padding: 0 32px; border: 0; border-radius: 999px; background: var(--acc); color: #231000;
      font-size: 15px; font-weight: 700; white-space: nowrap; cursor: pointer; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45); transition: transform .15s, background .15s; }
    .fab:hover { background: var(--acc-hover); transform: translateY(-1px); }
    .fab:active { transform: scale(.97); }
    .fab:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
    @media (max-width: 1100px) {
      :host { bottom: var(--map-clearance, 38px); }
    }
    @media (max-width: 800px) {
      :host(:has(.pills)) {
        flex-direction: row;
        padding: 5px;
        border-radius: 32px;
        gap: 4px;
        background: linear-gradient(140deg,#ffffff10,transparent), var(--glass);
        backdrop-filter: blur(15px) saturate(145%) brightness(.82);
        border: 1px solid var(--edge);
        box-shadow: var(--shadow);
      }
      .pills { display: contents; }
      .pills .chip { width: clamp(68px, 23vw, 115px); height: 46px; padding: 0 3px; border: none; background: transparent; font-size: 12px; backdrop-filter: none; box-shadow: none; }
      .dice { width: 44px; height: 44px; }
      .pills + .dice { position: static; order: 1; box-shadow: none; background: var(--hover); backdrop-filter: none; }
      .pills .chip:last-child { order: 2; }
      .dot { display: none; }
      .fab { height: 46px; }
      .pills ~ .fab { width: clamp(96px, 27vw, 132px); padding: 0; font-size: 14px; gap: 6px; }
    }
    @media (max-width: 420px) {
      .pills .chip:last-child kb-icon { display: none; }
      .pills .chip { gap: 3px; font-size: 11px; }
    }
  `,
})
export class DockComponent {
  protected readonly layout = inject(LayoutStore);
  /** Limit the pills (the dashboard has no leaderboard/feed panels). */
  readonly only = input<PanelId[] | null>(null);
  readonly near = output<boolean>();
  readonly showSlots = input(false);
  readonly slots = output<void>();
  readonly pills = computed(() => {
    if (this.layout.sheetOpen()) return [];
    const only = this.only();
    // the chat opens from the navbar, not from a dock pill
    return this.layout.collapsedPills().filter((id) => id !== 'chat' && (!only || only.includes(id)));
  });
}
