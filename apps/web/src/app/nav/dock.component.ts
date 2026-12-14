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
      <button type="button" class="fab" (click)="near.emit($event.shiftKey)" [title]="t('near.manual')">
        <kb-icon name="nav" [size]="18" />{{ t('nav.near') }}
      </button>
    </ng-container>
  `,
  styles: `
    :host { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); z-index: 6; display: flex; flex-direction: column; align-items: center; gap: 10px; }
    .pills { display: flex; gap: 8px; }
    .pills .chip { border: 1px solid var(--edge); }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--ok); font-style: normal; }
    .fab { display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 50px; padding: 0 32px; border: 0; border-radius: 999px; background: var(--acc); color: #231000;
      font-size: 15px; font-weight: 700; white-space: nowrap; cursor: pointer; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45); transition: transform .15s, background .15s; }
    .fab:hover { background: var(--acc-hover); transform: translateY(-1px); }
    .fab:active { transform: scale(.97); }
    .fab:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
    @media (max-width: 560px) {
      :host { bottom: var(--map-clearance, 38px); }
      :host(:has(.pills)) {
        flex-direction: row;
        padding: 5px;
        border-radius: 32px;
        gap: 4px;
        background: var(--glass-strong);
        border: 1px solid var(--edge);
        box-shadow: 0 6px 24px #0006;
      }
      .pills { display: contents; }
      .pills .chip { width: clamp(88px, 27vw, 126px); height: 46px; padding: 0 3px; border: none; background: transparent; font-size: 12px; }
      .pills .chip:last-child { order: 2; }
      .dot { display: none; }
      .fab { height: 46px; }
      .pills + .fab { width: clamp(100px, 30vw, 132px); padding: 0; font-size: 14px; gap: 6px; }
    }
    @media (max-width: 359px) {
      .pills .chip { gap: 3px; font-size: 11px; }
    }
  `,
})
export class DockComponent {
  protected readonly layout = inject(LayoutStore);
  /** Limit the pills (the dashboard has no leaderboard/feed panels). */
  readonly only = input<PanelId[] | null>(null);
  readonly near = output<boolean>();
  readonly pills = computed(() => {
    if (this.layout.sheetOpen()) return [];
    const only = this.only();
    // the chat opens from the navbar, not from a dock pill
    return this.layout.collapsedPills().filter((id) => id !== 'chat' && (!only || only.includes(id)));
  });
}
