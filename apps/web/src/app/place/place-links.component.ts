import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { shortAddress, type NearItem } from '@kebabarium/shared';
import { NumPipe } from '../ui/num.pipe';

/** Other places to continue with. Real links; a plain click moves to the place without leaving the map. */
@Component({
  selector: 'kb-place-links',
  imports: [NumPipe, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
      <h2>{{ heading() }}</h2>
      <ul>
        @for (p of places(); track p.id) {
          <li>
            <a [href]="'/' + city() + '/place/' + p.id" (click)="choose($event, p.id)">
              <span class="who"><b>{{ p.name }}</b><span>{{ street(p.address) }}</span></span>
              <span class="far">{{ p.distanceM < 1000 ? t('near.m', { n: p.distanceM }) : t('near.km', { n: (p.distanceM / 1000 | num) }) }}
                <span>{{ t('near.walk', { min: p.walkMin }) }}</span></span>
            </a>
          </li>
        }
      </ul>
    </ng-container>
  `,
  styles: `
    :host { display: block; margin-top: 18px; }
    h2 { margin: 0 0 4px; font: 600 16px var(--font-display); }
    ul { list-style: none; margin: 0; padding: 0; }
    a { display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 52px; padding: 6px 8px; margin-inline: -8px; border-radius: 12px; color: inherit; text-decoration: none; }
    a:hover { background: var(--hover); }
    .who { min-width: 0; overflow-wrap: anywhere; }
    .who > *, .far > span { display: block; }
    span span { color: var(--dim); }
    .far { flex: none; text-align: right; font-variant-numeric: tabular-nums; }
  `,
})
export class PlaceLinksComponent {
  readonly heading = input.required<string>();
  readonly places = input.required<NearItem[]>();
  readonly city = input.required<string>();
  readonly pick = output<number>();
  readonly street = shortAddress;

  choose(event: MouseEvent, id: number): void {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.button) return;
    event.preventDefault();
    this.pick.emit(id);
  }
}
