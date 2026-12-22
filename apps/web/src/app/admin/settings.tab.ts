import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { ApiService, type AdminSettingsResponse, type NumericSetting, type SearchSettings } from '../core/api.service';

type ListKey = 'queries' | 'threadsQueries';
/** Upper estimate of scheduled runs in a month (31 days). */
const RUNS_PER_MONTH = 4 * 31;
/** Hourly run: discovery + refresh + Threads, plus one Threads token refresh, stay under 50 outgoing fetches. */
const HOURLY_LIMIT = 48;

interface NumField {
  key: NumericSetting;
  step: number;
  /** SKU whose monthly cap this per-run number spends, for the "≈ N / month" projection. */
  sku?: string;
}

const GROUPS: Array<{ id: string; fields: NumField[] }> = [
  { id: 'map', fields: [{ key: 'tileKm', step: 0.1 }, { key: 'maxPagesPerSearch', step: 1 }] },
  {
    id: 'hourly',
    fields: [
      { key: 'discoveryCallsPerRun', step: 1, sku: 'places.text_search_ids' },
      { key: 'refreshPerRun', step: 1, sku: 'places.details_enterprise_atmosphere' },
      { key: 'threadsPerRun', step: 1, sku: 'threads.search' },
    ],
  },
  { id: 'manual', fields: [{ key: 'scanCallsPerRequest', step: 1 }] },
  { id: 'dead', fields: [{ key: 'deadNotSeenDays', step: 1 }, { key: 'deadNoActivityDays', step: 1 }] },
];

/** Admin tab: every search keyword and sync limit, editable with bounds, monthly projections and a save button. */
@Component({
  selector: 'kb-admin-settings',
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
      @if (draft(); as d) {
        <p class="muted intro">{{ t('admin.cfg.intro') }}</p>

        @for (list of lists; track list) {
          <div class="card">
            <b>{{ t('admin.cfg.' + list) }}</b>
            <p class="muted hint">{{ t('admin.cfg.' + list + 'Hint') }}</p>
            <div class="kws" [attr.data-list]="list">
              @for (w of d[list]; track w) {
                <span class="kw" [attr.data-kw]="w">{{ w }}<button type="button" [attr.data-remove]="w" [attr.aria-label]="t('admin.cfg.remove') + ' ' + w" (click)="removeWord(list, w)">×</button></span>
              } @empty {
                <span class="muted">{{ t('admin.cfg.noWords') }}</span>
              }
            </div>
            <div class="tools add">
              <input #box class="field" [attr.data-add]="list" maxlength="40" [placeholder]="t('admin.cfg.addPlaceholder')" (keyup.enter)="addWord(list, box)" />
              <button type="button" class="chip sm" (click)="addWord(list, box)">{{ t('admin.cfg.add') }}</button>
            </div>
            @if (err()?.field === list) {<p class="danger" [attr.data-err]="list">{{ err()!.message }}</p>}
          </div>
        }

        @for (g of groups; track g.id) {
          <div class="card">
            <b>{{ t('admin.cfg.group.' + g.id) }}</b>
            @if (g.id === 'hourly') {
              <p class="muted hint" data-hourly [class.warn]="hourly() > hourlyLimit">{{ t('admin.cfg.hourlyTotal', { n: hourly(), max: hourlyLimit }) }}</p>
            }
            <div class="grid">
              @for (f of g.fields; track f.key) {
                <label class="num">
                  <span>{{ t('admin.cfg.f.' + f.key) }}</span>
                  <input
                    class="field"
                    type="number"
                    [attr.data-num]="f.key"
                    [min]="bounds()[f.key][0]"
                    [max]="bounds()[f.key][1]"
                    [step]="f.step"
                    [value]="d[f.key]"
                    (input)="setNum(f.key, $any($event.target).value)"
                  />
                  <small class="muted">{{ t('admin.cfg.f.' + f.key + 'Hint') }} · {{ bounds()[f.key][0] }}–{{ bounds()[f.key][1] }}</small>
                  @if (f.sku) {
                    <small class="proj" [attr.data-proj]="f.key" [class.warn]="monthly(f.key) > (d.caps[f.sku] ?? 0)">
                      {{ t('admin.cfg.perMonth', { n: monthly(f.key), cap: d.caps[f.sku] ?? 0 }) }}
                    </small>
                  }
                  @if (err()?.field === f.key) {<small class="danger" [attr.data-err]="f.key">{{ err()!.message }}</small>}
                </label>
              }
            </div>
          </div>
        }

        <div class="card">
          <b>{{ t('admin.cfg.group.caps') }}</b>
          <p class="muted hint">{{ t('admin.cfg.capsHint') }}</p>
          <div class="grid">
            @for (sku of skus(); track sku) {
              <label class="num">
                <span>{{ sku }}</span>
                <input class="field" type="number" min="0" [max]="capMax()[sku]" step="1" [attr.data-cap]="sku" [value]="d.caps[sku]" (input)="setCap(sku, $any($event.target).value)" />
                <small class="muted">{{ t('admin.cfg.free', { n: capMax()[sku] }) }}</small>
                @if (err()?.field === 'caps.' + sku) {<small class="danger" [attr.data-err]="'caps.' + sku">{{ err()!.message }}</small>}
              </label>
            }
          </div>
        </div>

        <div class="bar">
          <button type="button" class="chip acc" data-save [disabled]="!dirty() || saving()" (click)="save()">{{ t('admin.save') }}</button>
          <button type="button" class="chip" data-undo [disabled]="!dirty()" (click)="undo()">{{ t('admin.cfg.undo') }}</button>
          <button type="button" class="chip" data-save-defaults (click)="toDefaults()">{{ t('admin.cfg.defaults') }}</button>
          <span class="muted" data-status>
            @if (status() === 'saved') {
              <span>{{ t('admin.cfg.saved') }}</span>
            } @else if (dirty()) {
              <span>{{ t('admin.cfg.unsaved') }}</span>
            }
          </span>
          @if (err() && !fieldShown()) {<span class="danger">{{ err()!.message }}</span>}
        </div>
      } @else {
        <p class="muted">…</p>
      }
    </ng-container>
  `,
  styleUrl: './admin.scss',
  styles: `
    .intro { margin: 0 0 12px; font-size: 13px; }
    .card { margin-bottom: 12px; }
    .hint { margin: 4px 0 10px; font-size: 12px; }
    .hint.warn, .proj.warn { color: var(--bad); font-weight: 700; }
    .kws { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
    .kw { display: inline-flex; align-items: center; gap: 4px; padding: 4px 4px 4px 10px; border-radius: 999px; background: var(--hover); font-size: 13px; }
    .kw button { width: 22px; height: 22px; border: 0; border-radius: 50%; background: none; color: var(--dim); cursor: pointer; font-size: 15px; line-height: 1; }
    .kw button:hover { background: rgba(255, 255, 255, .1); color: var(--fg); }
    .add { margin: 0; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 14px; margin-top: 8px; }
    .num { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
    .num .field { width: 100%; }
    .num small { font-size: 11px; }
    .proj { color: var(--dim); }
    .bar { position: sticky; bottom: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 -14px -14px; padding: 10px 14px 12px; background: #141417; border-top: 1px solid var(--edge); border-radius: 0 0 var(--radius) var(--radius); z-index: 2; }
    .danger { color: var(--bad); }
  `,
})
export class SettingsTab {
  private readonly api = inject(ApiService);
  readonly lists: ListKey[] = ['queries', 'threadsQueries'];
  readonly groups = GROUPS;
  readonly hourlyLimit = HOURLY_LIMIT;

  private readonly server = signal<AdminSettingsResponse | null>(null);
  readonly draft = signal<SearchSettings | null>(null);
  readonly saving = signal(false);
  readonly status = signal<'saved' | null>(null);
  readonly err = signal<{ field: string | null; message: string } | null>(null);

  readonly bounds = computed(() => this.server()!.bounds);
  readonly capMax = computed(() => this.server()!.capMax);
  readonly skus = computed(() => Object.keys(this.server()?.capMax ?? {}));
  readonly dirty = computed(() => JSON.stringify(this.draft()) !== JSON.stringify(this.server()?.settings ?? null));
  readonly hourly = computed(() => {
    const d = this.draft();
    return d ? d.discoveryCallsPerRun + d.refreshPerRun + d.threadsPerRun : 0;
  });
  readonly fieldShown = computed(() => {
    const f = this.err()?.field;
    return !!f && (f === 'queries' || f === 'threadsQueries' || f.startsWith('caps.') || f in (this.server()?.bounds ?? {}));
  });

  constructor() {
    this.api.admin.settings().subscribe((r) => this.apply(r));
  }

  monthly(key: NumericSetting): number {
    return (this.draft()?.[key] ?? 0) * RUNS_PER_MONTH;
  }

  addWord(list: ListKey, box: HTMLInputElement): void {
    const w = box.value.trim().replace(/\s+/g, ' ');
    box.value = '';
    if (!w) return;
    this.patch((d) => (d[list].some((x) => x.toLowerCase() === w.toLowerCase()) ? d : { ...d, [list]: [...d[list], w] }));
  }

  removeWord(list: ListKey, w: string): void {
    this.patch((d) => ({ ...d, [list]: d[list].filter((x) => x !== w) }));
  }

  setNum(key: NumericSetting, raw: string): void {
    const v = Number(raw);
    if (raw === '' || !Number.isFinite(v)) return;
    this.patch((d) => ({ ...d, [key]: v }));
  }

  setCap(sku: string, raw: string): void {
    const v = Number(raw);
    if (raw === '' || !Number.isFinite(v)) return;
    this.patch((d) => ({ ...d, caps: { ...d.caps, [sku]: v } }));
  }

  undo(): void {
    this.draft.set(this.server()?.settings ?? null);
    this.err.set(null);
  }

  toDefaults(): void {
    const s = this.server();
    if (s) this.patch(() => structuredClone(s.defaults));
  }

  save(): void {
    const d = this.draft();
    if (!d) return;
    this.saving.set(true);
    this.err.set(null);
    this.api.admin.saveSettings(d).subscribe({
      next: (r) => {
        this.apply(r);
        this.status.set('saved');
        this.saving.set(false);
      },
      error: (e: HttpErrorResponse) => {
        const body = e.error?.error as { message?: string; field?: string } | undefined;
        this.err.set({ field: body?.field ?? null, message: body?.message ?? e.message });
        this.saving.set(false);
      },
    });
  }

  private apply(r: AdminSettingsResponse): void {
    this.server.set(r);
    this.draft.set(structuredClone(r.settings));
  }

  private patch(fn: (d: SearchSettings) => SearchSettings): void {
    const d = this.draft();
    if (!d) return;
    this.draft.set(fn(d));
    this.status.set(null);
  }
}
