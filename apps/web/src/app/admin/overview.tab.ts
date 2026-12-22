import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type { City } from '@kebabarium/shared';
import { ApiService, type AdminOverview } from '../core/api.service';
import { formatCount } from '../ui/count';
import { asTimeLang, reviewTime } from '../ui/time';
import { AdminJobsComponent } from './jobs.component';

export type AdminTab = 'overview' | 'cities' | 'discover' | 'places' | 'chains' | 'moderation' | 'sync' | 'settings';

/** First admin screen: the selected city in numbers, what needs attention, and the scan/rating jobs. */
@Component({
  selector: 'kb-admin-overview',
  imports: [TranslocoDirective, AdminJobsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
      @if (data(); as d) {
        <p class="muted when">
          {{ t('admin.lastSync') }}: <b>{{ when(d.lastSyncAt) }}</b> · {{ t('admin.lastScan') }}: <b>{{ when(d.lastScanAt) }}</b>
        </p>

        @if (d.launch; as a) {
          <h3>kebabarium.com · {{ t('admin.launchWeek') }}</h3>
          <div class="tiles summary">
            <div class="tile"><b>{{ n(a.visits) }}</b><span>{{ t('admin.launchVisits') }}</span></div>
            <div class="tile"><b>{{ a.visits ? (100*a.plays/a.visits).toFixed(1)+'%' : '—' }}</b><span>{{ t('admin.launchConversion') }}</span></div>
          </div>
          <div class="actions">
            @for(key of actions;track key){
              <button type="button" class="tile" [attr.aria-pressed]="metric()===key" (click)="metric.set(key)">
                <span>{{t('admin.actions.'+key)}}</span>
                <b>{{n(a[key])}}</b>
              </button>
            }
          </div>
          <details><summary>{{t('admin.actions.help')}}</summary><p class="muted">{{t('admin.actions.note')}}</p></details>
          @if (d.channels?.length) {
            <table class="sources">
              <thead><tr><th>{{ t('admin.source') }}</th><th>{{ t('admin.launchVisits') }}</th><th>{{ t('admin.actions.'+metric()) }}</th><th>%</th></tr></thead>
              <tbody>
                @for (row of d.channels; track row.channel) {
                  <tr><th>{{ t('admin.sources.'+row.channel) }}</th><td>{{ n(row.visits) }}</td><td>{{ n(row[metric()]) }}</td>
                    <td>{{ metric()!=='returns_next' && row.visits ? (100*row[metric()]/row.visits).toFixed(1)+'%' : '—' }}</td></tr>
                }
              </tbody>
            </table>
          }
        }
        @if (d.cityRequests?.length) {
          <h3>{{t('expansion.queue')}}</h3>
          <p class="muted">{{t('expansion.note')}}</p>
          <table class="sources">
            <thead><tr><th>{{t('expansion.city')}}</th><th>{{t('expansion.votes')}}</th><th>{{t('expansion.status')}}</th></tr></thead>
            <tbody>
              @for (r of d.cityRequests; track r.country+r.cityKey) {
                <tr><th>{{countryName(r.country)}} · {{r.city}}</th><td>{{r.votes}}</td>
                  <td><button type="button" class="chip" [class.acc]="r.approved===1" [disabled]="saving()" (click)="decide(r.country,r.cityKey,true)">{{t(r.approved===1?'expansion.planned':'expansion.plan')}}</button>
                  <button type="button" class="chip" [disabled]="saving() || r.approved===0" (click)="decide(r.country,r.cityKey,false)">{{t('expansion.later')}}</button>
                  @if(r.approved===1){<button type="button" class="chip acc" (click)="setup.emit(r)">{{t('setup.connect')}} →</button>}</td></tr>
              }
            </tbody>
          </table>
          @if (failed()) { <p role="alert">{{t('review.errNetwork')}}</p> }
        }
        <h3>{{ t('admin.places') }}</h3>
        <div class="tiles">
          @for (k of placeKeys; track k) {
            <div class="tile" [class.warn]="(k === 'unrated' || k === 'deadCandidates') && d.places[k] > 0">
              <b [attr.data-n]="k">{{ n(d.places[k]) }}</b><span>{{ t('admin.n.' + k) }}</span>
            </div>
          }
        </div>

        <h3>{{ t('admin.reviewsTitle') }}</h3>
        <div class="tiles">
          @for (k of reviewKeys; track k) {
            <div class="tile" [class.warn]="(k === 'held' || k === 'pending') && d.reviews[k] > 0">
              <b [attr.data-n]="k">{{ n(d.reviews[k]) }}</b><span>{{ t('admin.n.' + k) }}</span>
            </div>
          }
        </div>

        <h3>{{ t('admin.attention') }}</h3>
        <ul class="todo">
          @if (d.reviews.held + d.reviews.pending > 0) {
            <li><span>{{ t('admin.todoModeration', { n: d.reviews.held + d.reviews.pending }) }}</span><button type="button" class="chip sm" data-go="moderation" (click)="open.emit('moderation')">{{ t('admin.moderation') }} →</button></li>
          }
          @if (d.places.deadCandidates > 0) {
            <li><span>{{ t('admin.todoCandidates', { n: d.places.deadCandidates }) }}</span><button type="button" class="chip sm" data-go="places" (click)="open.emit('places')">{{ t('admin.places') }} →</button></li>
          }
          @if (d.places.unrated > 0) {
            <li><span>{{ t('admin.todoUnrated', { n: d.places.unrated }) }}</span></li>
          }
          @if (d.reviews.held + d.reviews.pending === 0 && d.places.deadCandidates === 0 && d.places.unrated === 0) {
            <li class="muted">{{ t('admin.allGood') }}</li>
          }
        </ul>
      }
      <button class="chip" (click)="open.emit('cities')">{{t('admin.cities')}} · {{city().name}} →</button>
      <kb-admin-jobs [city]="city()" (finished)="load()" />
    </ng-container>
  `,
  styleUrl: './admin.scss',
  styles: `
    .tiles.summary {grid-template-columns:repeat(2,minmax(0,1fr))}
    .actions {display:grid;grid-template-columns:repeat(auto-fit,minmax(115px,1fr));gap:8px;margin:10px 0}
    details {font-size:12px;line-height:1.5;margin:8px 0}
    summary {color:var(--acc2);cursor:pointer}
    .actions button {cursor:pointer;color:var(--fg);text-align:left;justify-content:space-between}
    .actions button:hover,.actions [aria-pressed=true] {border-color:var(--acc);background:#ff861218}
    .actions [aria-pressed=true] b {color:var(--acc2)}
    .sources {width:100%;font-size:12px;font-variant-numeric:tabular-nums;border-collapse:collapse}
    .sources :is(th,td) {padding:8px 4px;text-align:right;border-bottom:1px solid #ffffff20}
    .sources th:first-child {text-align:left;color:var(--acc2)}
    h3 { font-family: var(--font-display); font-size: 13px; font-weight: 600; margin: 16px 0 8px; color: var(--dim); }
    .when { margin: 0; }
    .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 8px; }
    .tile { padding: 10px 12px; border-radius: 14px; background: rgba(255,255,255,.04); border: 1px solid var(--edge); display: flex; flex-direction: column; gap: 2px; }
    .tile b { font-family: var(--font-display); font-size: 20px; font-variant-numeric: tabular-nums; }
    .tile span { font-size: 11.5px; color: var(--dim); }
    .tile.warn { border-color: color-mix(in srgb, var(--acc2) 60%, transparent); }
    .tile.warn b { color: var(--acc2); }
    .todo { list-style: none; margin: 0 0 12px; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    .todo li { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 10px; border-radius: 12px; background: rgba(255,255,255,.04); font-size: 13px; }
  `,
})
export class OverviewTab {
  readonly city = input.required<City>();
  readonly setup=output<{country:string;city:string}>();
  readonly open = output<AdminTab>();
  readonly data = signal<AdminOverview | null>(null);
  readonly actions=['opens','nearby','plays','creates','joins','returns_next'] as const;
  readonly metric=signal<typeof this.actions[number]>('plays');
  readonly placeKeys = ['total', 'open', 'closedTemp', 'dead', 'hidden', 'unrated', 'deadCandidates'] as const;
  readonly reviewKeys = ['published', 'pending', 'held', 'google', 'threads'] as const;
  private readonly api = inject(ApiService);
  private readonly t = inject(TranslocoService);

  readonly saving=signal(false);
  readonly failed=signal(false);
  private readonly names=new Intl.DisplayNames([this.t.getActiveLang()], {type:'region'});
  countryName(code:string){return this.names.of(code)??code;}
  decide(country:string,key:string,approved:boolean) {
    this.saving.set(true);
    this.failed.set(false);
    this.api.decideCity(country,key,approved).subscribe({
      next:()=>{this.saving.set(false);this.load();},
      error:()=>{this.saving.set(false);this.failed.set(true);}
    });
  }
  constructor() {
    effect(() => {
      this.city();
      this.load();
    });
  }

  load(): void {
    this.api.admin.overview(this.city().slug).subscribe((d) => {if(this.city().slug===d.city.slug)this.data.set(d)});
  }
  n(v: number): string {
    return formatCount(this.t, v);
  }
  when(iso: string | null): string {
    return iso ? reviewTime(iso, asTimeLang(this.t.getActiveLang())).short : '—';
  }
}
