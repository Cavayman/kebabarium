import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { LayoutStore } from '../state/layout.store';
import { ViewStore } from '../state/view.store';
import { IconComponent, type IconName } from '../ui/icon.component';
import { LauncherActivity } from './launcher-activity';

export type Section = 'map' | 'top' | 'rate' | 'friends' | 'game';
const ACTIVITY_MS = 15_000;

/** The five things to do here, always in the same place. */
@Component({
  selector: 'kb-dock',
  imports: [IconComponent, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="glass" *transloco="let t" [attr.aria-label]="t('nav.menu')">
      @for (item of items; track item[0]) {
        <button type="button" [class.on]="current() === item[0]" [attr.aria-current]="current() === item[0] ? 'page' : null" [attr.data-section]="item[0]" (click)="go.emit(item[0])">
          <kb-icon [name]="item[1]" [size]="22" />{{ t('nav.' + item[0]) }}
          @if (item[0] === 'friends' && activity.unread()) {
            <em [attr.aria-label]="t('nav.unread', { n: activity.unread() })">{{ activity.unread() > 99 ? '99+' : activity.unread() }}</em>
          } @else if (item[0] === 'game' && activity.overtaker()) {
            <em [attr.aria-label]="t('nav.passed', { name: activity.overtaker() })" [title]="t('nav.passed', { name: activity.overtaker() })">↑</em>
          }
        </button>
      }
    </nav>
  `,
  styles: `
    :host { position: absolute; z-index: 6; left: 50%; bottom: var(--dock-bottom); translate: -50%; }
    nav { display: flex; gap: 4px; padding: 6px; border-radius: 34px; }
    button { position: relative; display: flex; align-items: center; justify-content: center; gap: 9px; min-width: 64px; height: 52px; padding: 0 18px; border: 0; border-radius: 28px; background: none; color: var(--fg); font: inherit; font-size: 16px; font-weight: 700; white-space: nowrap; cursor: pointer; transition: background .16s; }
    button:hover { background: var(--hover); }
    .on, .on:hover { background: var(--acc); color: var(--accent-ink); }
    em { position: absolute; top: 2px; left: 34px; min-width: 20px; padding: 0 5px; border-radius: 10px; background: #ff7d9c; color: #32061a; font: 800 12px/20px var(--font-body); text-align: center; }
    @media (max-width: 800px) {
      :host { left: 10px; right: 10px; translate: none; }
      nav { justify-content: space-between; gap: 0; padding: 5px; }
      button { flex: 1 1 0; flex-direction: column; gap: 3px; min-width: 0; padding: 0 2px; font-size: 13px; }
      em { left: 56%; }
    }
  `,
})
export class DockComponent {
  /** Choosing a place to rate happens in the list. */
  readonly rating = input(false);
  readonly go = output<Section>();
  protected readonly activity = inject(LauncherActivity);
  private readonly layout = inject(LayoutStore);
  private readonly view = inject(ViewStore);
  readonly items: [Section, IconName][] = [['map', 'map'], ['top', 'trophy'], ['rate', 'star'], ['friends', 'users'], ['game', 'gamepad']];
  readonly current = computed<Section | null>(() => {
    if (this.view.view() === 'dash') return null;
    if (this.rating()) return 'rate';
    switch (this.layout.section()) {
      case 'lb': return 'top';
      case 'groups': case 'chat': case 'feed': return 'friends';
      case 'cut': return 'game';
      default: return 'map';
    }
  });

  constructor() {
    void this.activity.tick();
    const timer = setInterval(() => void this.activity.tick(), ACTIVITY_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
