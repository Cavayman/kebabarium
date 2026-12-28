import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { shortAddress, type NearItem } from '@kebabarium/shared';

/** Other places to continue with. Real links; on the map a plain click moves to the place instead of leaving the page. */
@Component({
  selector: 'kb-place-links',
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
      <h4>{{ heading() }}</h4>
      <ul>
        @for (p of places(); track p.id) {
          <li>
            <a [href]="'/' + city() + '/place/' + p.id" (click)="choose($event, p.id)">
              <span class="who"><b>{{ p.name }}</b><span>{{ street(p.address) }}</span></span>
              <span class="far">{{ p.distanceM < 1000 ? t('near.m', { n: p.distanceM }) : t('near.km', { n: (p.distanceM / 1000).toFixed(1) }) }}
                <span>{{ t('near.walk', { min: p.walkMin }) }}</span></span>
            </a>
          </li>
        }
      </ul>
    </ng-container>
  `,
  styles: `
    :host { display: block; margin-top: 18px; }
    h4 { margin: 0 0 4px; font-size: 15px; font-weight: 800; }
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
  /** The map is on screen: report the choice instead of following the link. */
  readonly inPlace = input(false);
  readonly pick = output<number>();
  readonly street = shortAddress;
  private readonly router = inject(Router);

  choose(event: MouseEvent, id: number): void {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.button) return;
    event.preventDefault();
    if (this.inPlace()) this.pick.emit(id);
    else void this.router.navigate(['/', this.city(), 'place', id]);
  }
}
