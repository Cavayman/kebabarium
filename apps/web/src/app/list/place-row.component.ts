import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { shortAddress, type PlaceSummary } from '@kebabarium/shared';
import { Ninja } from '../ninja/ninja';
import { ratingLabel, shownRating } from '../place/rating';
import { formatCount } from '../ui/count';

/** A place in any list: its character, name, street and one rating with its source. */
@Component({
  selector: 'kb-place-row',
  imports: [Ninja, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" (click)="pick.emit()" *transloco="let t">
      @if (number(); as n) { <span class="no">{{ n }}</span> }
      <kb-ninja [place]="place()" />
      <span class="who">
        <b>{{ place().name }}</b>
        <span>{{ street() }}</span>
        @if (place().status === 'closed_temp') { <span class="shut">{{ t('card.closedTemp') }}</span> }
        @if (note()) { <span class="note">{{ note() }}</span> }
      </span>
      <span class="score">
        @if (rating(); as r) { <b>{{ label() }}</b> <small>{{ r.source === 'google' ? 'Google' : t('card.ours') }} {{ count(r.count) }}</small> }
        @else { <small>{{ t('card.noScore') }}</small> }
      </span>
    </button>
  `,
  styles: `
    button { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 66px; padding: 6px 4px; border: 0; border-radius: 16px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
    button:hover { background: var(--hover); }
    .no { flex: none; width: 26px; color: var(--acc2); font: 600 18px var(--font-display); text-align: center; }
    kb-ninja { flex: none; width: 42px; }
    .who { flex: 1; min-width: 0; font-size: 14px; line-height: 1.3; overflow-wrap: anywhere; }
    .who > * { display: block; }
    .who b { font-size: 16px; }
    .who span { color: var(--dim); }
    .who .shut, .who .note { color: var(--acc2); }
    .score { flex: none; max-width: 92px; text-align: right; }
    .score b { display: inline-block; padding: 1px 8px; border-radius: 9px; background: var(--acc); color: var(--accent-ink); font: 600 17px/1.5 var(--font-display); font-variant-numeric: tabular-nums; }
    small { display: block; margin-top: 2px; color: var(--dim); font-size: 13px; }
  `,
})
export class PlaceRow {
  readonly place = input.required<PlaceSummary>();
  readonly number = input<number | null>(null);
  readonly note = input('');
  readonly pick = output<void>();
  private readonly t = inject(TranslocoService);
  readonly rating = computed(() => shownRating(this.place()));
  readonly street = computed(() => shortAddress(this.place().address) || (this.place().district ?? ''));

  label(): string {
    return ratingLabel(this.place(), this.t.getActiveLang());
  }
  count(n: number): string {
    return n ? formatCount(this.t, n) : '';
  }
}
