import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, model, output, signal, untracked } from '@angular/core';
import type { HttpErrorResponse } from '@angular/common/http';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { placeTown, routeUrl, shortAddress, type PlaceDetail, type PlaceSummary, type ReviewResult } from '@kebabarium/shared';
import { ApiService } from '../core/api.service';
import { ConfigStore, localizedCity } from '../core/config.store';
import { launch } from '../core/launch';
import { ReviewFormComponent } from '../review/review-form.component';
import { ratingsText } from '../ui/count';
import { IconComponent } from '../ui/icon.component';
import { asTimeLang, reviewTime } from '../ui/time';
import { ToastService } from '../ui/toast';
import { PlaceFactsComponent } from './place-facts.component';
import { PlaceHero } from './place-hero.component';
import { PlaceLinksComponent } from './place-links.component';
import { VisitStore } from './visit.store';

/** Everything about one place with its character on top. The map and the page people reach from a search show this same card. */
@Component({
  selector: 'kb-place-card',
  imports: [PlaceHero, PlaceFactsComponent, PlaceLinksComponent, ReviewFormComponent, IconComponent, TranslocoDirective, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './place-card.component.html',
  styleUrl: './place-card.component.scss',
})
export class PlaceCardComponent {
  readonly placeId = input.required<number>();
  /** What the map already knows, shown while the rest is loading. */
  readonly summary = input<PlaceSummary>();
  readonly city = input('lviv');
  /** Opened by its own address: the way back leads to the city. */
  readonly entry = input(false);
  /** null: no rating form; a number: the form is open with that many stars chosen. */
  readonly rating = model<number | null>(null);
  readonly closed = output<void>();
  readonly pick = output<number>();
  readonly loaded = output<PlaceDetail>();
  readonly rated = output<ReviewResult & { placeId: number }>();

  private readonly api = inject(ApiService);
  private readonly cfg = inject(ConfigStore);
  private readonly transloco = inject(TranslocoService);
  private readonly toast = inject(ToastService);
  protected readonly visits = inject(VisitStore);
  private readonly lang = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });
  readonly routeUrl = routeUrl;

  readonly detail = signal<PlaceDetail | null>(null);
  readonly error = signal<'missing' | 'network' | null>(null);
  readonly loadingNext = signal(false);
  readonly nextFailed = signal(false);
  private nextPage?: { unsubscribe(): void };
  private readonly revision = signal(0);

  readonly place = computed<PlaceSummary | undefined>(() => {
    const summary = this.summary();
    const detail = this.detail();
    // Only city lists know the position in the ranking.
    return detail ? { ...detail, rank: summary?.rank } : summary;
  });
  readonly champion = computed(() => this.place()?.rank === 1);
  readonly cityInfo = computed(() => this.cfg.cities().find(c => c.slug === this.city()));
  readonly cityName = computed(() => {
    const city = this.cityInfo();
    return city ? localizedCity(city, this.lang()) : this.city();
  });
  readonly address = computed(() => {
    const address = this.place()?.address;
    const city = this.cityInfo();
    return [shortAddress(address), city ? placeTown(address ?? null, city, this.cityName()) : ''].filter(Boolean).join(', ');
  });
  /** Stars under the finger while rating. */
  readonly stars = linkedSignal(() => { this.placeId(); return 0; });
  readonly mood = computed(() => (this.rating() === null ? 0 : this.stars()));

  constructor() {
    effect((onCleanup) => {
      const id = this.placeId();
      this.revision();
      // A refresh keeps the card on screen; another place starts clean.
      if (untracked(this.detail)?.id !== id) this.detail.set(null);
      this.error.set(null);
      this.nextFailed.set(false);
      this.loadingNext.set(false);
      const sub = this.api.place(id).subscribe({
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

  refresh(): void {
    this.revision.update(n => n + 1);
  }

  loadNext(d: PlaceDetail): void {
    if (!d.hasMoreReviews || this.loadingNext()) return;
    this.loadingNext.set(true);
    this.nextFailed.set(false);
    this.nextPage = this.api.place(d.id, 50, d.reviews.length).subscribe({
      next: page => {
        const reviews = new Map([...d.reviews, ...page.reviews].map(r => [r.id, r]));
        this.detail.set({ ...d, reviews: [...reviews.values()], hasMoreReviews: page.hasMoreReviews });
        this.loadingNext.set(false);
      },
      error: () => {
        this.loadingNext.set(false);
        this.nextFailed.set(true);
      },
    });
  }

  onRated(result: ReviewResult & { placeId: number }): void {
    this.rating.set(null);
    this.toast.show(this.transloco.translate('review.sent', {
      status: this.transloco.translate(result.status === 'published' ? 'review.statusPublished' : 'review.statusPending'),
    }));
    this.refresh();
    this.rated.emit(result);
  }

  async share(): Promise<void> {
    const place = this.place();
    if (!place) return;
    const url = new URL(`/${encodeURIComponent(this.city())}/place/${place.id}`, location.origin).href;
    try {
      if (navigator.share) await navigator.share({ title: place.name, url });
      else {
        await navigator.clipboard.writeText(url);
        this.toast.show(this.transloco.translate('slots.copied'));
      }
    } catch { /* The visitor closed the share sheet, or the browser refused: the address bar has the same link. */ }
  }

  score(n: number): string {
    return n.toLocaleString(asTimeLang(this.lang()), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }
  ratings(n: number | null): string {
    return ratingsText(this.transloco, n ?? 0);
  }
  when(iso: string): { short: string; full: string } {
    return reviewTime(iso, asTimeLang(this.lang()));
  }
}
