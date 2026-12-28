import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type { LeaderboardKind, LeaderboardRow, PlaceSummary } from '@kebabarium/shared';
import { ApiService } from '../core/api.service';
import { PlaceRow } from '../list/place-row.component';
import { reviewsText } from '../ui/count';
import { GlassPanelComponent } from '../ui/glass-panel.component';
import { NumPipe } from '../ui/num.pipe';

export const TOP_SIZE = 10;
/** The city's first ten in the server's own order; the map shows the same ten. */
export function topPlaces(places: PlaceSummary[]): PlaceSummary[] {
  return places.filter(p => p.rank != null && p.rank <= TOP_SIZE).sort((a, b) => a.rank! - b.rank!);
}

@Component({
  selector: 'kb-leaderboard-panel',
  imports: [NumPipe, GlassPanelComponent, PlaceRow, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kb-glass-panel *transloco="let t" panelId="lb" [title]="t('lb.title', { city: cityName() })">
      <div class="seg" role="tablist">
        @for (k of kinds; track k) {
          <button type="button" role="tab" [class.on]="kind() === k" [attr.aria-selected]="kind() === k" (click)="kind.set(k)">{{ t('lb.' + k) }}</button>
        }
      </div>
      @if (kind() !== 'tasters') { <p class="why">{{ t('lb.why') }}</p> }
      <ol>
        @if (kind() === 'spots') {
          @for (p of top(); track p.id) {
            <li [class.first]="p.rank === 1"><kb-place-row [place]="p" [number]="p.rank!" [note]="p.rank === 1 ? t('lb.champion') : ''" (pick)="pick.emit(p.id)" /></li>
          } @empty { <li class="empty">{{ t('lb.empty') }}</li> }
        } @else {
          @for (r of rows(); track r.id) {
            <li>
              @if (r.kind === 'tasters') {
                <div class="group"><span class="no">{{ r.rank }}</span><b>{{ r.name }}</b><span>{{ reviews(r.value) }}</span></div>
              } @else {
                <button type="button" class="group" (click)="group.emit(r)"><span class="no">{{ r.rank }}</span><b>{{ r.name }}</b><span class="v">{{ r.value | num }}</span></button>
              }
            </li>
          } @empty {
            @if (failed()) {
              <li class="empty" role="alert">{{ t('review.errNetwork') }} <button type="button" class="chip" (click)="retry()">{{ t('common.retry') }}</button></li>
            } @else { <li class="empty">{{ t(loading() ? 'common.loading' : 'lb.empty') }}</li> }
          }
        }
      </ol>
    </kb-glass-panel>
  `,
  styles: `
    :host { display: contents; }
    .why { margin: 10px 4px 4px; color: var(--dim); font-size: 14px; line-height: 1.4; }
    ol { margin: 0; padding: 0; list-style: none; }
    .first { margin: 4px 0; padding: 4px 6px; border-radius: 20px; background: linear-gradient(110deg, #ffc85f3d, #ffc85f12); }
    .first ::ng-deep kb-ninja { width: 64px; }
    .group { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 52px; padding: 6px 4px; border: 0; border-radius: 14px; background: none; color: inherit; font: inherit; font-size: 15px; text-align: left; }
    button.group { cursor: pointer; }
    button.group:hover { background: var(--hover); }
    .group b { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .no { flex: none; width: 26px; color: var(--acc2); font: 600 18px var(--font-display); text-align: center; }
    .v { padding: 1px 8px; border-radius: 9px; background: var(--acc); color: var(--accent-ink); font: 600 16px/1.5 var(--font-display); }
    .empty { padding: 14px 4px; color: var(--dim); font-size: 15px; }
  `,
})
export class LeaderboardPanel {
  readonly city = input.required<string>();
  readonly places = input.required<PlaceSummary[]>();
  readonly cityName = input.required<string>();
  readonly pick = output<number>();
  /** A chain or a district: its places are shown on the map and in the list. */
  readonly group = output<LeaderboardRow>();

  readonly kinds: LeaderboardKind[] = ['spots', 'chains', 'districts', 'tasters'];
  readonly kind = signal<LeaderboardKind>('spots');
  readonly top = computed(() => topPlaces(this.places()));
  readonly rows = signal<LeaderboardRow[]>([]);
  readonly failed = signal(false);
  readonly loading = signal(false);
  private readonly attempt = signal(0);
  private readonly api = inject(ApiService);
  private readonly t = inject(TranslocoService);

  constructor() {
    effect((onCleanup) => {
      this.attempt();
      this.failed.set(false);
      this.rows.set([]);
      if (this.kind() === 'spots') return;
      this.loading.set(true);
      const sub = this.api.leaderboard(this.city(), this.kind()).subscribe({
        next: (r) => { this.rows.set(r); this.loading.set(false); },
        error: () => { this.failed.set(true); this.loading.set(false); },
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  retry(): void {
    this.attempt.update((n) => n + 1);
  }
  reviews(n: number): string {
    return reviewsText(this.t, n);
  }
}
