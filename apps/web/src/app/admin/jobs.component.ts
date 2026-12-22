import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type { City } from '@kebabarium/shared';
import { AdminJobs } from './admin-jobs.service';

/** "Scan the whole city" and "pull Google ratings" buttons with live progress. */
@Component({
  selector: 'kb-admin-jobs',
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
      @let same = jobs.scanCity()===city().slug;
      @let rated = jobs.ratingCity()===city().slug;
      @let busy = jobs.rating()||jobs.scanning();
      <div class="job">
        <button type="button" class="chip sm acc" data-scan (click)="scan()" [disabled]="busy||blockScan()">{{ t('admin.scanCity', { city: city().name }) }}</button>
        @if (same && jobs.scanTotal()) {
          <progress [value]="jobs.scanDone()" [max]="jobs.scanTotal()"></progress>
          <span class="muted">{{ jobs.scanDone() }} / {{ jobs.scanTotal() }} · +{{ jobs.scanAdded() }} {{ t('admin.scanNew') }} · {{jobs.calls()}} API</span>
        }
        @if(same && jobs.scanError()){<span class="danger">{{jobs.scanError()}}</span>}
      </div>
      <div class="job">
        <button type="button" class="chip sm" data-ratings (click)="ratings()" [disabled]="busy||blockRatings()">{{ t('admin.pullRatings') }} · {{city().name}}</button>
        @if (rated && jobs.ratingTotal()) {
          <progress [value]="jobs.ratingDone()" [max]="jobs.ratingTotal()"></progress>
          <span class="muted" data-ratings-progress>{{ jobs.ratingDone() }} / {{ jobs.ratingTotal() }} · +{{jobs.reviews()}} {{t('setup.flow.reviews')}}</span>
        }
        @if(rated && jobs.ratingError()){<span class="danger">{{jobs.ratingError()}}</span>}
      </div>
      @if(busy){
        <div class="job" role="status">
          <strong>{{jobs.scanning()?jobs.scanCity():jobs.ratingCity()}} · {{t('setup.flow.running')}}</strong>
          <button class="chip sm" [disabled]="jobs.stopping()" (click)="jobs.stopping.set(true)">{{t(jobs.stopping()?'setup.flow.stopping':'setup.flow.stop')}}</button>
        </div>
      }@else if(same && jobs.paused()){<small>{{t('setup.flow.paused')}}</small>}
    </ng-container>
  `,
  styleUrl: './admin.scss',
  styles: `
    .job { display: grid; grid-template-columns: auto 1fr auto; gap: 10px; align-items: center; font-size: 12px; margin: 8px 0; }
    .job .danger { grid-column: 1 / -1; }
    progress{accent-color:var(--ok);width:100%;min-width:42px}
    .job .chip{white-space:normal;height:auto;min-height:39px}
    @media(max-width:740px){.job{grid-template-columns:minmax(0,1fr)}}
    .bar { height: 8px; border-radius: 4px; background: var(--hover); overflow: hidden; }
    .bar i { display: block; height: 100%; background: var(--ok); transition: width .3s; }
  `,
})
export class AdminJobsComponent {
  readonly city = input.required<City>();
  /** Emitted after a job ends, so the host can reload its numbers. */
  readonly finished = output<void>();
  readonly blockScan=input(false);
  readonly blockRatings=input(false);
  private i18n=inject(TranslocoService);
  readonly jobs = inject(AdminJobs);

  pct(done: number, total: number): number {
    return total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  }
  async scan(): Promise<void> {
    const city=this.city();
    if(!confirm(this.i18n.translate('setup.flow.confirmScan',{city:city.name})))return;
    await this.jobs.scanAll(city.slug,this.jobs.paused());
    this.finished.emit();
  }
  async ratings(): Promise<void> {
    const city=this.city();
    if(!confirm(this.i18n.translate('setup.flow.confirmRatings',{city:city.name})))return;
    await this.jobs.pullRatings(city.slug);
    this.finished.emit();
  }
}
