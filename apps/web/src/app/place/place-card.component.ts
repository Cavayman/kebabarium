import { launch } from '../core/launch';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import type { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import {ConfigStore, localAddress} from '../core/config.store';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type { PlaceDetail } from '@kebabarium/shared';
import { ApiService } from '../core/api.service';
import { IconComponent } from '../ui/icon.component';
import { reviewsText, spotsText } from '../ui/count';
import { routeUrl } from '@kebabarium/shared';
import { asTimeLang, reviewTime } from '../ui/time';
import { LogoTileComponent } from './logo-tile.component';
import { PlaceFactsComponent } from './place-facts.component';
import { PlaceLinksComponent } from './place-links.component';

/** Detail card for a column: stays open until closed (no hover flicker). Also the body of the place page. */
@Component({
  selector: 'kb-place-card',
  imports: [PlaceFactsComponent, PlaceLinksComponent, LogoTileComponent, IconComponent, TranslocoDirective, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './place-card.component.html',
  styleUrl: './place-card.component.scss',
})
export class PlaceCardComponent {
  readonly placeId = input.required<number>();
  readonly champion = input(false);
  readonly city = input('lviv');
  /** Full page mode: more reviews, no close button. */
  readonly full = input(false);
  readonly embedded = input(false);
  readonly closed = output<void>();
  readonly rate = output<number>();
  /** Another place chosen from the lists below the reviews. */
  readonly pick = output<number>();
  private readonly cfg = inject(ConfigStore);
  readonly country = computed(() => this.cfg.cities().find(c => c.slug === this.city())?.country);
  readonly loaded = output<PlaceDetail>();

  readonly detail = signal<PlaceDetail | null>(null);
  readonly error = signal<'missing' | 'network' | null>(null);
  readonly loadingNext = signal(false);
  readonly nextFailed = signal(false);
  private nextPage?: { unsubscribe(): void };
  private readonly revision = signal(0);

  refresh(): void {
    this.revision.update(n => n + 1);
  }

  loadNext(d: PlaceDetail): void {
    if (!d.hasMoreReviews || this.loadingNext()) return;
    this.loadingNext.set(true);
    this.nextFailed.set(false);
    this.nextPage = this.api.place(d.id, 50, d.reviews.length).subscribe({
      next: page => {
        const reviews = new Map([...d.reviews,...page.reviews].map(r => [r.id,r]));
        this.detail.set({ ...d, reviews: [...reviews.values()], hasMoreReviews: page.hasMoreReviews });
        this.loadingNext.set(false);
      },
      error: () => {
        this.loadingNext.set(false);
        this.nextFailed.set(true);
      },
    });
  }
  private readonly api = inject(ApiService);
  address(s:string|null|undefined){return localAddress(s,this.transloco.getActiveLang())}
  private readonly transloco = inject(TranslocoService);

  constructor() {
    effect((onCleanup) => {
      const id = this.placeId();
      this.revision();
      this.detail.set(null);
      this.error.set(null);
      this.nextFailed.set(false);
      this.loadingNext.set(false);
      const sub = this.api.place(id, this.full() ? 50 : undefined).subscribe({
        next: (d) => {
          this.detail.set(d);
          launch.record('place');
          this.loaded.emit(d);
        },
        error: (e: HttpErrorResponse) => this.error.set(e.status === 404 ? 'missing' : 'network'),
      });
      onCleanup(() => {
        sub.unsubscribe();
        this.nextPage?.unsubscribe();
      });
    });
  }

  stars(n: number | null): string {
    return n ? '★'.repeat(n) : '';
  }

  readonly routeUrl = routeUrl;
  reviews(n: number): string {
    return reviewsText(this.transloco, n);
  }
  spots(n: number): string {
    return spotsText(this.transloco, n);
  }

  when(iso: string): { short: string; full: string } {
    return reviewTime(iso, asTimeLang(this.transloco.getActiveLang()));
  }
}
