import { env, SELF } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getCityBySlug } from '../src/db/cities';
import { runDiscovery } from '../src/sync/discovery';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, validateSettings, type SearchSettings } from '../src/sync/settings';
import { newStats } from '../src/sync/stats';
import { runThreads } from '../src/sync/threads';
import { cookieFrom, googleIdToken, MUTATE_HEADERS, seedDev } from './helpers';

const url = (p: string) => `http://kb.test${p}`;
let admin: string;
let user: string;

async function loginAs(sub: string, email: string) {
  const credential = await googleIdToken({ sub, email });
  const res = await SELF.fetch(url('/api/auth/google'), { method: 'POST', headers: MUTATE_HEADERS, body: JSON.stringify({ credential }) });
  return cookieFrom(res, 'kb_session')!;
}
const call = (method: string, path: string, cookie: string, body?: unknown) =>
  SELF.fetch(url(path), { method, headers: { ...MUTATE_HEADERS, Cookie: cookie }, body: body === undefined ? undefined : JSON.stringify(body) });

beforeAll(async () => {
  await seedDev();
  admin = await loginAs('admin-1', 'admin@example.com');
  user = await loginAs('user-s', 'user-s@example.com');
});
beforeEach(async () => {
  await env.DB.prepare(`DELETE FROM settings`).run();
});

describe('search settings', () => {
  it('falls back to the built-in defaults until something is saved', async () => {
    expect(await loadSettings(env.DB)).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.queries).toEqual(['шаурма', 'кебаб', 'doner', 'шаверма']);
  });

  it('cleans the keyword lists: trims, drops empties and duplicates', () => {
    const r = validateSettings({ ...DEFAULT_SETTINGS, queries: ['  шаурма ', '', 'Шаурма', 'falafel'] });
    expect(r.ok && r.value.queries).toEqual(['шаурма', 'falafel']);
  });

  it('refuses values that would cost money or break the Workers fetch limit', () => {
    const bad = (patch: Partial<SearchSettings>) => validateSettings({ ...DEFAULT_SETTINGS, ...patch });
    expect(bad({ queries: [] })).toMatchObject({ ok: false, field: 'queries' });
    expect(bad({ caps: { ...DEFAULT_SETTINGS.caps, 'places.details_enterprise_atmosphere': 1001 } })).toMatchObject({ ok: false, field: 'caps.places.details_enterprise_atmosphere' });
    expect(bad({ caps: { ...DEFAULT_SETTINGS.caps, 'places.details_pro': 5001 } })).toMatchObject({ ok: false, field: 'caps.places.details_pro' });
    expect(bad({ tileKm: 0.1 })).toMatchObject({ ok: false, field: 'tileKm' });
    expect(bad({ maxPagesPerSearch: 4 })).toMatchObject({ ok: false, field: 'maxPagesPerSearch' });
    expect(bad({ scanCallsPerRequest: 49 })).toMatchObject({ ok: false, field: 'scanCallsPerRequest' });
    // hourly run: discovery + refresh + threads + 1 token refresh must stay under 50 outgoing fetches
    expect(bad({ discoveryCallsPerRun: 40, refreshPerRun: 5, threadsPerRun: 5 })).toMatchObject({ ok: false, field: 'discoveryCallsPerRun' });
    expect(bad({ discoveryCallsPerRun: 1.5 })).toMatchObject({ ok: false, field: 'discoveryCallsPerRun' });
  });

  it('restarts the discovery pass when the keywords or the tile size change', async () => {
    await env.DB.prepare(`INSERT OR REPLACE INTO sync_cursor (key, value) VALUES ('discovery:centre:lviv', '17'), ('threads:token', '{"token":"x","expiresAt":null}')`).run();
    await saveSettings(env.DB, { ...DEFAULT_SETTINGS, refreshPerRun: 2 });
    expect(await env.DB.prepare(`SELECT value FROM sync_cursor WHERE key = 'discovery:centre:lviv'`).first()).toEqual({ value: '17' });
    await saveSettings(env.DB, { ...DEFAULT_SETTINGS, queries: ['falafel'] });
    expect(await env.DB.prepare(`SELECT value FROM sync_cursor WHERE key = 'discovery:centre:lviv'`).first()).toBeNull();
    expect(await env.DB.prepare(`SELECT value FROM sync_cursor WHERE key = 'threads:token'`).first()).not.toBeNull();
    expect((await loadSettings(env.DB)).queries).toEqual(['falafel']);
  });

  it('discovery searches the saved keywords', async () => {
    const lviv = (await getCityBySlug(env.DB, 'lviv'))!;
    const asked: string[] = [];
    const f = (async (_i: RequestInfo | URL, init?: RequestInit) => {
      asked.push((JSON.parse(String(init?.body)) as { textQuery: string }).textQuery);
      return new Response(JSON.stringify({ places: [] }));
    }) as typeof fetch;
    const cfg = { ...DEFAULT_SETTINGS, queries: ['falafel', 'гірос'] };
    await runDiscovery(env.DB, { ...env, GOOGLE_PLACES_KEY: 'k' }, lviv, newStats(), f, 2, cfg);
    expect(asked).toEqual(['falafel', 'гірос']);
  });

  it('Threads searches its own keyword list with the city name', async () => {
    const lviv = (await getCityBySlug(env.DB, 'lviv'))!;
    const qs: string[] = [];
    const f = (async (i: RequestInfo | URL) => {
      qs.push(new URL(String(i)).searchParams.get('q')!);
      return new Response(JSON.stringify({ data: [] }));
    }) as typeof fetch;
    await runThreads(env.DB, { ...env, THREADS_TOKEN: 't' }, lviv, newStats(), f, 1, { ...DEFAULT_SETTINGS, threadsQueries: ['донер'] });
    expect(qs).toEqual(['донер Львів']);
  });
});

describe('admin search settings API', () => {
  it('is admin-only', async () => {
    expect((await call('GET', '/api/admin/settings', user)).status).toBe(403);
    expect((await call('PUT', '/api/admin/settings', user, { refreshPerRun: 2 })).status).toBe(403);
  });

  it('returns the current values with defaults, bounds and the free monthly amounts', async () => {
    const res = await call('GET', '/api/admin/settings', admin);
    expect(res.status).toBe(200);
    const b = (await res.json()) as { settings: SearchSettings; defaults: SearchSettings; bounds: Record<string, [number, number]>; capMax: Record<string, number> };
    expect(b.settings).toEqual(DEFAULT_SETTINGS);
    expect(b.defaults).toEqual(DEFAULT_SETTINGS);
    expect(b.bounds.tileKm).toEqual([0.5, 5]);
    expect(b.capMax['places.details_enterprise_atmosphere']).toBe(1000);
  });

  it('saves a partial change and rejects an invalid one with the field name', async () => {
    const ok = await call('PUT', '/api/admin/settings', admin, { queries: ['шаурма', 'falafel'], refreshPerRun: 2 });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { settings: SearchSettings }).settings).toMatchObject({ queries: ['шаурма', 'falafel'], refreshPerRun: 2, tileKm: 1.5 });
    const bad = await call('PUT', '/api/admin/settings', admin, { tileKm: 50 });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: { code: 'validation_error', field: 'tileKm' } });
    expect((await loadSettings(env.DB)).tileKm).toBe(1.5);
  });

  it('ignores unknown fields instead of storing them', async () => {
    expect((await call('PUT', '/api/admin/settings', admin, { junk: 1, caps: { 'x.sku': 5 } })).status).toBe(200);
    const raw = (await env.DB.prepare(`SELECT value FROM settings WHERE key = 'search'`).first<{ value: string }>())!.value;
    expect(raw).not.toContain('junk');
    expect(raw).not.toContain('x.sku');
  });

  it('the budget page shows the saved caps', async () => {
    await saveSettings(env.DB, { ...DEFAULT_SETTINGS, caps: { ...DEFAULT_SETTINGS.caps, 'places.details_enterprise_atmosphere': 700 } });
    const b = (await (await call('GET', '/api/admin/budget', admin)).json()) as { usage: Array<{ sku: string; cap: number }> };
    expect(b.usage.find((u) => u.sku === 'places.details_enterprise_atmosphere')!.cap).toBe(700);
  });
});

describe('hourly allowance split', () => {
  it('splits calls evenly and rotates the remainder between cities by hour', async () => {
    const { share } = await import('../src/sync/run');
    expect(share(20, 2, 0)).toEqual([10, 10]);
    expect(share(1, 2, 0)).toEqual([1, 0]);
    expect(share(1, 2, 1)).toEqual([0, 1]);
    expect(share(5, 3, 2)).toEqual([2, 1, 2]);
    expect(share(0, 2, 0)).toEqual([0, 0]);
  });
});
