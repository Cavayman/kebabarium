import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { VisitStore, type Trip } from './visit.store';

/** "How was it?" after a trip. A star opens that place with the rating already chosen. */
@Component({
  selector: 'kb-visit-ask',
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visits.asking(); as trip) {
      <section class="glass" *transloco="let t" [attr.aria-label]="t('visit.question')">
        <p>{{ t('visit.question') }} <b>{{ trip.name }}</b></p>
        <div class="stars">
          @for (n of [1, 2, 3, 4, 5]; track n) {
            <button type="button" [attr.aria-label]="n + ' ★'" (click)="answer(trip, n)">★</button>
          }
        </div>
        <button type="button" class="later" (click)="visits.answered()">{{ t('visit.later') }}</button>
      </section>
    }
  `,
  styles: `
    :host { display: block; }
    section { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 12px; padding: 8px 14px; border-radius: 24px; }
    p { flex: 1 1 100%; margin: 4px 0 0; font-size: 15px; overflow-wrap: anywhere; }
    .stars { display: flex; margin-left: -10px; }
    button { min-width: 44px; height: 44px; border: 0; background: none; color: var(--acc2); font: inherit; font-size: 26px; line-height: 1; cursor: pointer; }
    .stars:hover button { color: var(--acc); }
    .stars button:hover ~ button { color: var(--muted); }
    .later { margin-left: auto; font-size: 14px; font-weight: 700; color: var(--dim); }
    .later:hover { color: var(--fg); }
  `,
})
export class VisitAsk {
  protected readonly visits = inject(VisitStore);
  readonly rate = output<{ trip: Trip; stars: number }>();

  answer(trip: Trip, stars: number): void {
    this.visits.answered();
    this.rate.emit({ trip, stars });
  }
}
