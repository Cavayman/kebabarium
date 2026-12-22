import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { ViewStore } from '../state/view.store';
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
      <div class="actions">
      @if (showSlots()) {
        <button class="dice glass" type="button" (click)="slots.emit()" [title]="t('slots.title')" [attr.aria-label]="t('slots.title')">
          <kb-icon name="dice" [size]="21" />
        </button>
      }
      <button type="button" class="fab" (click)="near.emit($event.shiftKey)" [title]="t('near.manual')">
        <kb-icon name="nav" [size]="18" />{{ t('nav.near') }}
      </button>
      @if (showGame() && (view.view()==='dash' || !layout.isOpen('cut'))) {
        <button type="button" class="arcade" (click)="startGame()" aria-label="Cut Kebab">
          <svg class="spit" viewBox="0 0 32 36" aria-hidden="true" shape-rendering="crispEdges">
            <path fill="#301131" d="M13 0h6v4h8v3h2v8h-2v6h-3v5h-4v3h5v3h2v4H5v-4h2v-3h5v-3H8v-5H5v-6H3V7h2V4h8Z"/>
            <path fill="#ffad29" d="M15 1h2v5h-2zM5 8h22v6h-2v6h-3v5H10v-5H7v-6H5Z"/>
            <path fill="#c03623" d="M17 9h10v4h-3v5h-2v5h-4v2h-6v-2h4v-3H8v-3h10v-2H6v-3h11Z"/>
            <path fill="#ffe990" d="M7 8h10v2H7zM9 13h5v2H9zM11 18h4v2h-4zM20 12h4v2h-4z"/>
            <path fill="#84e275" d="M6 6h7v2H6zM18 6h6v2h-6z"/>
            <path fill="#fff1d4" d="M14 26h4v5h-4zM9 31h14v2H9z"/>
            <path fill="#ea7fa7" d="M7 33h18v1H7z"/>
            <path fill="#fff894" d="M1 18h2v2h2v2H3v2H1v-2H0v-2h1zM28 1h2v2h2v2h-2v2h-2V5h-2V3h2z"/>
          </svg>
          <span>Cut Kebab</span>
          <svg class="play" viewBox="0 0 12 14" aria-hidden="true"><path fill="currentColor" d="M1 1v12l10-6z"/></svg>
        </button>
      }
      </div>
    </ng-container>
  `,
  styles: `
    :host { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); z-index: 6; display: flex; flex-direction: column; align-items: center; gap: 10px; }
    .actions { display: contents; }
    .arcade {
      position: relative; display: inline-flex; align-items: center; justify-content: center;
      height: 50px; gap: 7px; padding: 0 15px 0 8px; border-radius: 17px;
      cursor: pointer; white-space: nowrap; border: 2px solid #ff95d2;
      color: #fff6df; font: 900 15px/1 var(--font-display, system-ui);
      background: linear-gradient(160deg, #9e225d, #51164d 50%, #36134e);
      box-shadow: inset 0 -4px #0004, 0 4px 0 #161616, 0 8px 18px #0007;
      transition: transform .16s;
    }
    .spit { width: 33px; height: 38px; }
    .play { width: 13px; height: 15px; color: #ffe477; }
    .arcade:hover { transform: translateY(-2px); border-color: #ffdc88; }
    .arcade:active { transform: translateY(2px); }
    .arcade:focus-visible { outline: 2px solid white; outline-offset: 4px; }
    @media (prefers-reduced-motion: no-preference) {
      .spit { animation: toss-spit 3.8s ease-in-out infinite; }
      @keyframes toss-spit {
        0%, 75%, 100% { transform: none; }
        83% { transform: translateY(-4px) rotate(-9deg); }
        92% { transform: translateY(1px) rotate(5deg); }
      }
    }
    @media (min-width: 1041px) {
      .actions:has(.arcade) { display: flex; align-items: center; gap: 10px; }
      .actions:has(.arcade) .dice { position: static; order: 2; }
      .arcade { order: -1; }
    }
    @media (min-width: 801px) and (max-width: 1040px) {
      .arcade { order: -1; }
    }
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
      .arcade { position: absolute; bottom: calc(100% + 10px); left: 50%; translate: -50% 0; height: 46px; font-size: 14px; }
      :host(:not(:has(.pills)):has(.arcade)) { flex-direction:row;gap:6px }
      .actions:only-child:has(.arcade) .dice {position:static;order:2}
      .actions:only-child .arcade {position:static;translate:none;order:-1;font-size:12px;padding:0 8px;gap:3px}
      .actions:only-child .arcade .spit {width:23px}
      .actions:only-child:has(.arcade) .fab {width:clamp(96px,29vw,132px);padding:0;font-size:14px}
      :host(:has(.pills)) {
        flex-direction: row;
        padding: 5px;
        border-radius: 32px;
        gap: 4px;
        background: var(--glass-surface);
        -webkit-backdrop-filter: var(--glass-filter);
        backdrop-filter: var(--glass-filter);
        border: 1px solid var(--edge);
        box-shadow: var(--shadow);
      }
      .pills { display: contents; }
      .pills .chip { width: clamp(68px, 23vw, 115px); height: 46px; padding: 0 3px; border: none; background: transparent; font-size: 12px; backdrop-filter: none; box-shadow: none; }
      .dice { width: 44px; height: 44px; }
      .pills + .actions .dice { position: static; order: 1; box-shadow: none; background: var(--hover); backdrop-filter: none; }
      .pills .chip:last-child { order: 2; }
      .dot { display: none; }
      .fab { height: 46px; }
      .pills + .actions .fab { width: clamp(96px, 27vw, 132px); padding: 0; font-size: 14px; gap: 6px; }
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
  readonly showGame = input(false);
  readonly view=inject(ViewStore);
  startGame(){
    if(this.view.view()==='dash')this.view.set('3d');
    this.layout.open('cut');
  }
  readonly showSlots = input(false);
  readonly slots = output<void>();
  readonly pills = computed(() => {
    if (this.layout.sheetOpen()) return [];
    const only = this.only();
    // the chat opens from the navbar, not from a dock pill
    return this.layout.collapsedPills().filter((id) => id !== 'chat' && (!only || only.includes(id)));
  });
}
