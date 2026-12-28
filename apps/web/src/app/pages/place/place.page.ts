import {ActivatedRoute} from '@angular/router';
import { ChangeDetectionStrategy, Component, effect, inject, input, numberAttribute, signal, viewChild } from '@angular/core';
import { PageHeader } from '../../nav/page-header';
import { toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { placeHeading, placeTown, type PlaceDetail, type PlaceSummary } from '@kebabarium/shared';
import { PlaceCardComponent } from '../../place/place-card.component';
import { ReviewModalComponent } from '../../review/review-modal.component';
import { ToastService } from '../../ui/toast';
import { ConfigStore, localizedCity } from '../../core/config.store';

/** /:city/place/:id — the full card with all reviews and move history. */
@Component({
  selector: 'kb-place-page',
  imports: [PlaceCardComponent, ReviewModalComponent, PageHeader, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="wrap" *transloco="let t">
      <kb-page-header [city]="city()"/>
      <kb-place-card [placeId]="id()" [city]="city()" [full]="true" (rate)="reviewing.set(true)" (loaded)="onLoaded($event)" />
    </main>
    @if (reviewing() && place(); as p) {
      <kb-review-modal [places]="[p]" [placeId]="p.id" (closed)="reviewing.set(false)" (submitted)="onReviewed($event.status)" />
    }
  `,
  styles: `
    :host { display: block; height: 100dvh; overflow-y: auto; }
    .wrap { max-width: 640px; margin: 0 auto; padding: 16px 12px 48px; display: flex; flex-direction: column; gap: 12px; }

  `,
})
export class PlacePage {
  private readonly cfg = inject(ConfigStore);
  constructor() {
    // A direct place link can open the login dialog without visiting the map first.
    void this.cfg.load();
    // The same title the server sends, so it survives the page starting up.
    effect(() => {
      const place = this.place();
      if (!place) return;
      const lang = this.lang();
      const city = this.cfg.cities().find(c => c.slug === this.city());
      this.title.setTitle([placeHeading(place), city && placeTown(place.address, city, localizedCity(city, lang))].filter(Boolean).join(' · ')
        + (lang === 'uk' ? ' | Кебабаріум' : ' | Kebabarium'));
    });
  }

  readonly city = input.required<string>();
  readonly id = input.required({ transform: numberAttribute });
  readonly reviewing = signal(inject(ActivatedRoute).snapshot.queryParamMap.get("review")==="1");
  private readonly card = viewChild(PlaceCardComponent);
  readonly place = signal<PlaceSummary | null>(null);
  private readonly title = inject(Title);
  private readonly toast = inject(ToastService);
  private readonly t = inject(TranslocoService);
  private readonly lang = toSignal(this.t.langChanges$, { initialValue: this.t.getActiveLang() });

  onLoaded(d: PlaceDetail): void {
    this.place.set(d);
  }

  onReviewed(status: 'published' | 'pending'): void {
    this.card()?.refresh();
    this.toast.show(this.t.translate('review.sent', { status: this.t.translate(status === 'published' ? 'review.statusPublished' : 'review.statusPending') }));
  }
}
