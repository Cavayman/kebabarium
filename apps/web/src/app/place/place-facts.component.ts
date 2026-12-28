import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { openState, parseHours, timeZone, weekRows, type DiscoverySource, type PlaceFacts } from '@kebabarium/shared';
import { asTimeLang } from '../ui/time';

const SOURCES: Record<DiscoverySource, string> = {
  osm: 'OpenStreetMap', wikidata: 'Wikidata', foursquare: 'Foursquare', overture: 'Overture Maps', alltheplaces: 'All the Places',
};
/** 1 January 2024 was a Monday. */
const weekday = (day: number, lang: string, style: 'short' | 'long') =>
  new Intl.DateTimeFormat(lang, { weekday: style, timeZone: 'UTC' }).format(Date.UTC(2024, 0, 1 + day));

/** Hours and contacts found in open data, each with its origin. Unknown hours are said to be unknown. */
@Component({
  selector: 'kb-place-facts',
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
      @if (part() === 'hours') {
      @if (now(); as state) {
        <details>
          <summary>
            <b [class.shut]="!state.open">
              @if (state.open) {
                {{ state.until ? t('card.openUntil', { time: state.until }) : t('card.openAlways') }}
              } @else if (state.inDays === 0) {
                {{ t('card.opensToday', { time: state.opens }) }}
              } @else if (state.inDays === 1) {
                {{ t('card.opensTomorrow', { time: state.opens }) }}
              } @else {
                {{ t('card.opensLater', { day: day(today() + state.inDays), time: state.opens }) }}
              }
            </b>
            <span>{{ t('card.week') }}</span>
          </summary>
          <dl>
            @for (row of rows(); track row.from) {
              <div><dt>{{ days(row.from, row.to) }}</dt><dd>{{ row.hours || t('card.dayOff') }}</dd></div>
            }
          </dl>
        </details>
      } @else {
        <p class="unknown">{{ t('card.hoursUnknown') }}</p>
      }
      } @else if (facts(); as f) {
        @if (f.phone || f.website || f.social) {
          <p class="contacts">
            @if (f.phone) { <a [href]="'tel:' + f.phone">{{ f.phone }}</a> }
            @if (f.website) { <a [href]="f.website" target="_blank" rel="noopener noreferrer nofollow">{{ host(f.website) }}</a> }
            @if (f.social) { <a [href]="f.social" target="_blank" rel="noopener noreferrer nofollow">{{ host(f.social) }}</a> }
          </p>
        }
        @for (s of f.sources; track s.source) {
          <small>
            @if (s.url) { <a [href]="s.url" target="_blank" rel="noopener noreferrer nofollow">{{ name(s.source) }}</a> } @else { {{ name(s.source) }} }
            · {{ t('card.checked', { date: date(s.checkedAt) }) }}
          </small>
        }
      }
    </ng-container>
  `,
  styles: `
    :host { display: block; }
    summary { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 2px 12px; min-height: 32px; cursor: pointer; font-size: 14px; }
    summary span { color: var(--dim); text-decoration: underline; text-underline-offset: 3px; }
    b { color: var(--ok); }
    .shut { color: var(--acc2); }
    dl { margin: 0 0 8px; }
    dl div { display: flex; justify-content: space-between; gap: 12px; padding: 3px 0; }
    dd { margin: 0; font-variant-numeric: tabular-nums; }
    p { margin: 6px 0; }
    .unknown { margin: 0; }
    .unknown, small { color: var(--dim); }
    .contacts { display: flex; flex-wrap: wrap; gap: 0 18px; }
    .contacts a { display: inline-flex; align-items: center; min-height: 44px; color: var(--acc2); overflow-wrap: anywhere; }
    small { display: block; font-size: 12px; }
    small a { color: inherit; }
  `,
})
export class PlaceFactsComponent {
  readonly facts = input.required<PlaceFacts | null>();
  readonly country = input<string>();
  /** Hours answer "can I go now" and stay on top; contacts and origins come later in the card. */
  readonly part = input<'hours' | 'contacts'>('hours');
  private readonly transloco = inject(TranslocoService);
  private readonly week = computed(() => parseHours(this.facts()?.hours));
  readonly now = computed(() => {
    const week = this.week();
    return week && openState(week, new Date(), timeZone(this.country()));
  });
  readonly rows = computed(() => weekRows(this.week() ?? []));

  private get lang() { return asTimeLang(this.transloco.getActiveLang()); }
  /** Monday-first index of today in the city. */
  today(): number {
    const name = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: timeZone(this.country()) }).format(new Date());
    return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(name);
  }
  day(index: number): string { return weekday(index % 7, this.lang, 'long'); }
  days(from: number, to: number): string {
    return weekday(from, this.lang, 'short') + (to > from ? '–' + weekday(to, this.lang, 'short') : '');
  }
  host(url: string): string { return new URL(url).hostname.replace(/^www\./, ''); }
  name(source: DiscoverySource): string { return SOURCES[source]; }
  date(iso: string): string { return new Date(iso).toLocaleDateString(this.lang, { day: 'numeric', month: 'long', year: 'numeric' }); }
}
