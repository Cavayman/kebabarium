import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { AdminSettingsResponse, SearchSettings } from '../core/api.service';
import { provideTestI18n } from '../core/testing';
import { SettingsTab } from './settings.tab';

const defaults: SearchSettings = {
  queries: ['шаурма', 'кебаб', 'doner', 'шаверма'],
  threadsQueries: ['шаурма', 'кебаб', 'doner', 'шаверма'],
  tileKm: 1.5,
  maxPagesPerSearch: 3,
  discoveryCallsPerRun: 20,
  scanCallsPerRequest: 40,
  refreshPerRun: 1,
  threadsPerRun: 2,
  deadNotSeenDays: 30,
  deadNoActivityDays: 180,
  caps: { 'places.text_search_ids': 30000, 'places.details_pro': 4800, 'places.details_enterprise_atmosphere': 950, 'threads.search': 1800 },
};
const response = (settings: SearchSettings = defaults): AdminSettingsResponse => ({
  settings,
  defaults,
  bounds: {
    tileKm: [0.5, 5], maxPagesPerSearch: [1, 3], discoveryCallsPerRun: [0, 40], scanCallsPerRequest: [5, 45],
    refreshPerRun: [0, 10], threadsPerRun: [0, 10], deadNotSeenDays: [7, 365], deadNoActivityDays: [30, 1095],
  },
  capMax: { 'places.text_search_ids': 100000, 'places.details_pro': 5000, 'places.details_enterprise_atmosphere': 1000, 'threads.search': 3000 },
});

describe('search settings tab', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideTestI18n()] });
    http = TestBed.inject(HttpTestingController);
  });

  function render(s = defaults) {
    const f = TestBed.createComponent(SettingsTab);
    f.detectChanges();
    http.expectOne('/api/admin/settings').flush(response(s));
    f.detectChanges();
    return f;
  }
  const el = (f: { nativeElement: HTMLElement }, sel: string) => f.nativeElement.querySelector(sel) as HTMLElement;
  const words = (f: { nativeElement: HTMLElement }, list: string) =>
    [...f.nativeElement.querySelectorAll(`[data-list="${list}"] .kw`)].map((e) => (e as HTMLElement).dataset['kw']);

  it('shows every keyword and number from the server', () => {
    const f = render();
    expect(words(f, 'queries')).toEqual(defaults.queries);
    expect((el(f, '[data-num="tileKm"]') as HTMLInputElement).value).toBe('1.5');
    expect((el(f, '[data-cap="places.details_enterprise_atmosphere"]') as HTMLInputElement).value).toBe('950');
    expect((el(f, '[data-save]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('adds and removes keywords, edits a number and saves only on click', () => {
    const f = render();
    const box = el(f, '[data-add="queries"]') as HTMLInputElement;
    box.value = ' falafel ';
    box.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
    f.detectChanges();
    expect(box.value).toBe('');
    (el(f, '[data-list="queries"] [data-remove="кебаб"]')).click();
    const num = el(f, '[data-num="refreshPerRun"]') as HTMLInputElement;
    num.value = '2';
    num.dispatchEvent(new Event('input'));
    f.detectChanges();
    expect(words(f, 'queries')).toEqual(['шаурма', 'doner', 'шаверма', 'falafel']);
    expect((el(f, '[data-save]') as HTMLButtonElement).disabled).toBe(false);
    el(f, '[data-save]').click();
    const req = http.expectOne('/api/admin/settings');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toMatchObject({ queries: ['шаурма', 'doner', 'шаверма', 'falafel'], refreshPerRun: 2 });
    req.flush(response({ ...defaults, queries: ['шаурма', 'doner', 'шаверма', 'falafel'], refreshPerRun: 2 }));
    f.detectChanges();
    expect((el(f, '[data-save]') as HTMLButtonElement).disabled).toBe(true);
    expect(el(f, '[data-status]').textContent).toContain('Збережено');
  });

  it('warns when the scheduled refresh would run out of the monthly cap', () => {
    const f = render();
    const num = el(f, '[data-num="refreshPerRun"]') as HTMLInputElement;
    num.value = '8';
    num.dispatchEvent(new Event('input'));
    f.detectChanges();
    expect(el(f, '[data-proj="refreshPerRun"]').classList).toContain('warn');
  });

  it('shows the server error next to the bad field and resets to defaults', () => {
    const f = render({ ...defaults, tileKm: 2 });
    el(f, '[data-save-defaults]').click();
    f.detectChanges();
    expect((el(f, '[data-num="tileKm"]') as HTMLInputElement).value).toBe('1.5');
    el(f, '[data-save]').click();
    http.expectOne('/api/admin/settings').flush({ error: { code: 'validation_error', message: '0.5–5', field: 'tileKm' } }, { status: 400, statusText: 'Bad Request' });
    f.detectChanges();
    expect(el(f, '[data-err="tileKm"]').textContent).toContain('0.5–5');
  });
});
