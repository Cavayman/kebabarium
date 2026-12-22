import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute,RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { ConfigStore } from '../core/config.store';
import { CitiesTab } from './cities.tab';
import { discoveryCities } from '@kebabarium/shared';
import { DiscoveryTab } from './discovery.tab';
import { ChainsTab } from './chains.tab';
import { ModerationTab } from './moderation.tab';
import { OverviewTab, type AdminTab } from './overview.tab';
import { PlacesTab } from './places.tab';
import { SettingsTab } from './settings.tab';
import { SyncTab } from './sync.tab';

const CITY_KEY = 'kb.admin.city';

@Component({
  selector: 'kb-admin',
  imports: [RouterLink, TranslocoDirective, OverviewTab, CitiesTab, DiscoveryTab, PlacesTab, ChainsTab, ModerationTab, SyncTab, SettingsTab],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="wrap" *transloco="let t">
      <header class="top">
        <a class="chip glass" routerLink="/">← {{ t('notFound.back') }}</a>
        <h1>{{ t('admin.title') }}</h1>
        <a class="chip" routerLink="/admin/groups">{{t('groups.title')}}</a>
        @if (cfg.cities().length) {
          <label class="city">
            <span class="muted">{{ t('nav.city') }}</span>
            <select class="field" data-city [value]="city()?.slug" (change)="pickCity($any($event.target).value)">
              @for (c of options(); track c.id) {
                <option [value]="c.slug" [selected]="c.slug===city()?.slug">{{ c.name }}{{ c.id < 0 ? ' · ' + t('finder.preview') : '' }}</option>
              }
            </select>
          </label>
        }
      </header>
      <nav class="seg">
        @for (x of tabs; track x) {
          <button type="button" [attr.data-tab]="x" [class.on]="tab() === x" (click)="selectTab(x)">{{ t('admin.' + x) }}</button>
        }
      </nav>
      <section class="glass box">
        @if (city(); as c) {
          @switch (tab()) {
            @case ('cities') { <kb-admin-cities [seed]="seed()" [city]="c" (created)="pickCity($event)" (open)="hidden.set($event==='hidden');tab.set($event==='hidden'?'places':$event)"/> }
            @case ('overview') { <kb-admin-overview (setup)="seed.set($event);tab.set('cities')" [city]="c" (open)="tab.set($event)" /> }
            @case ('places') { <kb-admin-places [city]="c" [initialHidden]="hidden()"/> }
            @case ('discover') { @for (current of [c]; track current.id) { <kb-admin-discovery [city]="current" /> } }
            @case ('chains') { <kb-admin-chains [city]="c" /> }
            @case ('moderation') { <kb-admin-moderation [city]="c" /> }
            @case ('sync') { <kb-admin-sync [city]="c" /> }
            @case ('settings') { <kb-admin-settings /> }
          }
        }
      </section>
    </main>
  `,
  styles: `
    :host { display: block; height: 100%; overflow: auto; }
    .wrap { max-width: 1180px; margin: 0 auto; padding: 16px 12px 48px; display: flex; flex-direction: column; gap: 12px; }
    .top { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
    h1 { margin: 0; font-family: var(--font-display); font-size: 20px; font-weight: 600; }
    .city { margin-left: auto; display: flex; align-items: center; gap: 8px; font-size: 12px; }
    .city .field { width: auto; }
    .seg { display:flex;max-width:100%;overflow-x:auto;justify-content:start }
    .seg button {flex:1 0 auto;min-height:36px;padding-inline:14px}
    .box { padding: 14px; border-radius: var(--radius); }
  `,
})
export class AdminPage {
  protected readonly cfg = inject(ConfigStore);
  readonly hidden=signal(false);
  readonly seed=signal<{country:string;city:string}|null>(null);
  readonly tabs: AdminTab[] = ['overview','cities','discover', 'places', 'chains', 'moderation', 'sync', 'settings'];
  private readonly initialCity=inject(ActivatedRoute).snapshot.queryParamMap.get('manage');
  private readonly discoverSlug=inject(ActivatedRoute).snapshot.queryParamMap.get('discover');
  readonly tab = signal<AdminTab>(this.discoverSlug?'discover':this.initialCity?'cities':'overview');
  private readonly slug = signal<string | null>(this.discoverSlug||this.initialCity||readCity());
  readonly options = computed(() => {
    const active=this.cfg.cities();
    if (!active.length || this.tab()!=='discover') return active;
    return [...active,...discoveryCities.filter(p=>!active.some(c=>c.slug===p.slug))];
  });
  readonly city = computed(() => {
    const cities = this.options();
    return cities.find((c) => c.slug === this.slug()) ?? cities[0] ?? null;
  });

  constructor() {
    void this.cfg.load();
  }

  selectTab(tab:AdminTab){
    this.seed.set(null);
    this.hidden.set(false);
    this.tab.set(tab);
    if(tab==='discover') this.pickCity(this.city()?.slug ?? '');
    else if(location.pathname==='/admin' && location.search.includes('discover='))
      history.replaceState(history.state,'','/admin');
  }
  pickCity(slug: string): void {
    if(location.pathname==='/admin' && this.tab()==='discover') history.replaceState(history.state,'','/admin?discover='+encodeURIComponent(slug));
    else if(this.initialCity) history.replaceState(history.state,'','/admin?manage='+encodeURIComponent(slug));
    this.slug.set(slug);
    if((this.city()?.id??0)<0) return;
    try {
      localStorage.setItem(CITY_KEY, slug);
    } catch {
      /* private mode */
    }
  }
}

function readCity(): string | null {
  try {
    return localStorage.getItem(CITY_KEY);
  } catch {
    return null;
  }
}
