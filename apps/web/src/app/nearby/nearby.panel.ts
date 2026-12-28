import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type { NearItem, NearResponse } from '@kebabarium/shared';
import { PlaceRow } from '../list/place-row.component';
import { GlassPanelComponent } from '../ui/glass-panel.component';
import { asTimeLang } from '../ui/time';
import type { Radius } from './nearby.service';

@Component({
  selector: 'kb-nearby-panel',
  imports: [GlassPanelComponent, PlaceRow, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kb-glass-panel *transloco="let t" panelId="near" [title]="t(manual() ? 'near.point' : 'near.title')" (closed)="closed.emit()">
      <div class="seg" role="radiogroup" [attr.aria-label]="t('near.radius')">
        @for (r of radii; track r) {
          <button type="button" role="radio" [attr.aria-checked]="result()?.radiusKm === r" [class.on]="result()?.radiusKm === r" (click)="radius.emit(r)">{{ t('near.km', { n: r }) }}</button>
        }
      </div>
      @if (result()?.autoWidened) { <p>{{ t('near.widened', { km: result()!.radiusKm }) }}</p> }
      <ul>
        @for (p of result()?.items ?? []; track p.id; let i = $index) {
          <li [style.animation-delay.ms]="i * 90"><kb-place-row [place]="p" [note]="far(p)" (pick)="pick.emit(p.id)" /></li>
        } @empty { <li class="none">{{ t('near.empty') }}</li> }
      </ul>
    </kb-glass-panel>
  `,
  styles: `
    :host { display: contents; }
    p, .none { margin: 10px 4px 0; color: var(--dim); font-size: 14px; }
    ul { margin: 6px 0 0; padding: 0; list-style: none; }
    @media (prefers-reduced-motion: no-preference) { li { animation: near-in .4s cubic-bezier(.2, 1.4, .4, 1) backwards; } }
    @keyframes near-in { from { transform: translateY(10px); opacity: 0; } }
  `,
})
export class NearbyPanel {
  readonly manual = input(false);
  readonly result = input<NearResponse | null>(null);
  readonly radius = output<Radius>();
  readonly pick = output<number>();
  readonly closed = output<void>();
  readonly radii: Radius[] = [1, 2, 5];
  private readonly t = inject(TranslocoService);

  far(p: NearItem): string {
    const distance = p.distanceM < 1000 ? this.t.translate('near.m', { n: p.distanceM }) : this.t.translate('near.km', { n: (p.distanceM / 1000).toLocaleString(asTimeLang(this.t.getActiveLang()), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });
    return distance + ' · ' + this.t.translate('near.walk', { min: p.walkMin });
  }
}
