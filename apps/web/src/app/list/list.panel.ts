import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import type { PlaceSummary } from '@kebabarium/shared';
import { GlassPanelComponent } from '../ui/glass-panel.component';
import { IconComponent } from '../ui/icon.component';
import { PlaceRow } from './place-row.component';
import { GOOD_RATING, PlacesFilter } from './places.filter';

const PAGE = 30;

/** Every place of the city, or the ones matching the search, best first. */
@Component({
  selector: 'kb-list-panel',
  imports: [GlassPanelComponent, IconComponent, PlaceRow, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kb-glass-panel *transloco="let t" panelId="list" [title]="rating() ? t('list.rate') : t('list.title', { city: cityName() })">
      <div class="filters">
        <button type="button" class="chip" (click)="near.emit()"><kb-icon name="nav" [size]="15" />{{ t('nav.near') }}</button>
        <button type="button" class="chip" [class.on]="filter.good()" [attr.aria-pressed]="filter.good()" (click)="filter.good.set(!filter.good())">Google {{ t('list.from', { n: good }) }}</button>
        @if (districts().length > 1) {
          <select class="chip" [class.on]="filter.district() !== null" [attr.aria-label]="t('list.district')" (change)="filter.district.set($any($event.target).value || null)">
            <option value="" [selected]="filter.district() === null">{{ t('list.district') }}</option>
            @for (d of districts(); track d) { <option [value]="d" [selected]="filter.district() === d">{{ d }}</option> }
          </select>
        }
        @if (chains().length) {
          <select class="chip" [class.on]="filter.chain() !== null" [attr.aria-label]="t('list.chain')" (change)="filter.chain.set(+$any($event.target).value || null)">
            <option value="" [selected]="filter.chain() === null">{{ t('list.chain') }}</option>
            @for (c of chains(); track c[0]) { <option [value]="c[0]" [selected]="filter.chain() === c[0]">{{ c[1] }}</option> }
          </select>
        }
      </div>
      <p class="count" role="status">
        <span>{{ t('list.open', { n: open() }) }}@if (closed()) {, {{ t('list.closed', { n: closed() }) }}}</span>
        @if (filter.active()) { <button type="button" (click)="filter.reset()">{{ t('list.reset') }}</button> }
      </p>
      <ul>
        @for (p of rows(); track p.id) { <li><kb-place-row [place]="p" (pick)="pick.emit(p.id)" /></li> }
        @empty { <li class="none">{{ t('list.empty') }}</li> }
      </ul>
      @if (rows().length < sorted().length) {
        <button type="button" class="chip next" (click)="shown.set(shown() + step)">{{ t('card.nextReviews') }} · {{ sorted().length - rows().length }}</button>
      }
    </kb-glass-panel>
  `,
  styles: `
    :host { display: contents; }
    .filters { display: flex; flex-wrap: wrap; gap: 8px; }
    .filters .chip { height: 44px; border: 1px solid var(--edge); font-size: 14px; }
    select { max-width: 150px; text-overflow: ellipsis; }
    option { background: var(--solid); color: var(--fg); }
    @media (max-width: 800px) { .filters { flex-wrap: nowrap; flex: none; margin: 0 -14px; padding: 0 14px; overflow-x: auto; scrollbar-width: none; } .filters > * { flex: none; } }
    .on { background: var(--fg); color: var(--accent-ink); }
    .count { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 40px; margin: 4px 4px 0; color: var(--dim); font-size: 14px; }
    .count button { min-height: 40px; padding: 0 4px; border: 0; background: none; color: var(--acc2); font: inherit; font-weight: 700; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
    ul { margin: 0; padding: 0; list-style: none; }
    .none { padding: 18px 4px; color: var(--dim); font-size: 15px; }
    .next { flex: none; height: 44px; margin-top: 8px; }
  `,
})
export class ListPanel {
  readonly places = input.required<PlaceSummary[]>();
  readonly results = input.required<PlaceSummary[]>();
  readonly cityName = input.required<string>();
  /** Choosing what to rate rather than where to go. */
  readonly rating = input(false);
  readonly pick = output<number>();
  readonly near = output<void>();
  protected readonly filter = inject(PlacesFilter);
  readonly good = GOOD_RATING.toLocaleString('uk');
  readonly step = PAGE;

  readonly sorted = computed(() => this.results().filter(p => p.status !== 'dead')
    .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.name.localeCompare(b.name)));
  readonly shown = linkedSignal({
    source: () => [this.filter.query(), this.filter.good(), this.filter.district(), this.filter.chain()].join('\n'),
    computation: () => PAGE,
  });
  readonly rows = computed(() => this.sorted().slice(0, this.shown()));
  readonly closed = computed(() => this.sorted().filter(p => p.status === 'closed_temp').length);
  readonly open = computed(() => this.sorted().length - this.closed());
  readonly districts = computed(() => [...new Set(this.places().map(p => p.district).filter((d): d is string => !!d))].sort((a, b) => a.localeCompare(b)));
  readonly chains = computed(() => {
    const names = new Map<number, string>();
    for (const p of this.places()) if (p.chainId && p.chainName) names.set(p.chainId, p.chainName);
    return [...names].sort((a, b) => a[1].localeCompare(b[1]));
  });
}
