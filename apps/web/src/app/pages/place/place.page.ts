import {ActivatedRoute} from '@angular/router';
import { ChangeDetectionStrategy, Component, inject, input, numberAttribute, signal, viewChild } from '@angular/core';
import { PageHeader } from '../../nav/page-header';
import { Title } from '@angular/platform-browser';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type { PlaceDetail, PlaceSummary } from '@kebabarium/shared';
import { PlaceCardComponent } from '../../place/place-card.component';
import { ReviewModalComponent } from '../../review/review-modal.component';
import { ToastService } from '../../ui/toast';
import { ConfigStore } from '../../core/config.store';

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
  constructor() {
    // A direct place link can open the login dialog without visiting the map first.
    void inject(ConfigStore).load();
  }

  readonly city = input.required<string>();
  readonly id = input.required({ transform: numberAttribute });
  readonly reviewing = signal(inject(ActivatedRoute).snapshot.queryParamMap.get("review")==="1");
  private readonly card = viewChild(PlaceCardComponent);
  readonly place = signal<PlaceSummary | null>(null);
  private readonly title = inject(Title);
  private readonly toast = inject(ToastService);
  private readonly t = inject(TranslocoService);

  onLoaded(d: PlaceDetail): void {
    this.place.set(d);
    this.title.setTitle(`${d.name} · ${this.t.getActiveLang()==='uk'?'Кебабаріум':'Kebabarium'}`);
  }

  onReviewed(status: 'published' | 'pending'): void {
    this.card()?.refresh();
    this.toast.show(this.t.translate('review.sent', { status: this.t.translate(status === 'published' ? 'review.statusPublished' : 'review.statusPending') }));
  }
}
