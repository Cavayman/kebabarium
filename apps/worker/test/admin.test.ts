import { env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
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
  SELF.fetch(url(path), {
    method,
    headers: { ...MUTATE_HEADERS, Cookie: cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeAll(async () => {
  await seedDev();
  admin = await loginAs('admin-1', 'admin@example.com');
  user = await loginAs('user-1', 'user1@example.com');
});

describe('admin guard', () => {
  it('refuses regular users and anonymous visitors', async () => {
    expect((await call('GET', '/api/admin/places?city=lviv', user)).status).toBe(403);
    expect((await SELF.fetch(url('/api/admin/places?city=lviv'))).status).toBe(401);
  });
});

describe('overview', () => {
  it('counts visits and first cuts separately without a user session', async () => {
    const count = (event: string) => SELF.fetch(url('/api/launch/'+event), {method:'POST',headers:{...MUTATE_HEADERS,'X-KB-Source':'threads'}});
    expect((await SELF.fetch(url('/api/launch/play'), {method:'POST'})).status).toBe(403);
    expect((await count('other')).status).toBe(400);
    for (const event of ['visit','visit','play']) expect((await count(event)).status).toBe(204);
    const res = await call('GET','/api/admin/overview?city=lviv',admin);
    expect(await res.json()).toMatchObject({launch:{visits:2,plays:1},channels:[{channel:'threads',visits:2,plays:1}]});
  });
  it('summarises a city with numbers taken straight from the data', async () => {
    const res = await call('GET', '/api/admin/overview?city=lviv', admin);
    expect(res.status).toBe(200);
    const b = (await res.json()) as {
      city: { slug: string; name: string };
      places: Record<'total' | 'open' | 'closedTemp' | 'dead' | 'hidden' | 'unrated' | 'deadCandidates', number>;
      reviews: Record<'published' | 'pending' | 'held' | 'google' | 'threads', number>;
      lastSyncAt: string | null;
    };
    const n = async (sql: string) => (await env.DB.prepare(sql).first<{ n: number }>())!.n;
    expect(b.city).toEqual({ slug: 'lviv', name: 'Львів' });
    expect(b.places).toEqual({
      total: await n(`SELECT COUNT(*) AS n FROM places WHERE city_id = 1`),
      open: await n(`SELECT COUNT(*) AS n FROM places WHERE city_id = 1 AND status = 'open'`),
      closedTemp: await n(`SELECT COUNT(*) AS n FROM places WHERE city_id = 1 AND status = 'closed_temp'`),
      dead: await n(`SELECT COUNT(*) AS n FROM places WHERE city_id = 1 AND status = 'dead'`),
      hidden: await n(`SELECT COUNT(*) AS n FROM places WHERE city_id = 1 AND status = 'hidden'`),
      unrated: await n(`SELECT COUNT(*) AS n FROM places WHERE city_id = 1 AND status != 'hidden' AND google_rating IS NULL`),
      deadCandidates: await n(`SELECT COUNT(*) AS n FROM places WHERE city_id = 1 AND dead_candidate = 1`),
    });
    expect(b.reviews.published).toBe(await n(`SELECT COUNT(*) AS n FROM ratings r JOIN places p ON p.id = r.place_id WHERE p.city_id = 1 AND r.status = 'published'`));
    expect(b.reviews.google).toBe(await n(`SELECT COUNT(*) AS n FROM external_reviews WHERE city_id = 1 AND source = 'google'`));
    expect(b.places.total).toBeGreaterThan(0);
  });

  it('is for admins only and knows only real cities', async () => {
    expect((await call('GET', '/api/admin/overview?city=lviv', user)).status).toBe(403);
    expect((await call('GET', '/api/admin/overview?city=atlantis', admin)).status).toBe(404);
  });
});

describe('places & chains', () => {
  it('lists and filters places', async () => {
    const res = await call('GET', '/api/admin/places?city=lviv&status=dead', admin);
    const body = (await res.json()) as { items: { id: number }[]; total: number };
    expect(body).toMatchObject({ total: 1, items: [{ id: 12 }] });
    const q = (await (await call('GET', '/api/admin/places?city=lviv&q=кебаб', admin)).json()) as { total: number };
    expect(q.total).toBe(2);
  });

  it('sorts places by Google reviews, rating or newest, and refuses unknown sorts', async () => {
    type Row = { id: number; googleRating: number | null; googleRatingCount: number | null };
    const list = async (sort: string) => ((await (await call('GET', `/api/admin/places?city=lviv&sort=${sort}`, admin)).json()) as { items: Row[] }).items;
    const desc = (xs: (number | null)[]) => xs.every((x, i) => i === 0 || (x ?? -1) <= (xs[i - 1] ?? -1));
    expect(desc((await list('reviews')).map((r) => r.googleRatingCount))).toBe(true);
    expect(desc((await list('rating')).map((r) => r.googleRating))).toBe(true);
    const newest = (await list('newest')).map((r) => r.id);
    expect(newest).toEqual([...newest].sort((a, b) => b - a));
    expect((await call('GET', '/api/admin/places?city=lviv&sort=nope', admin)).status).toBe(400);
  });

  it('edits a place', async () => {
    const res = await call('PATCH', '/api/admin/places/9', admin, { logoUrl: 'https://example.com/l.png', district: 'Шевченківський' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: 9, logoUrl: 'https://example.com/l.png' });
  });

  it('moves a place: the old one dies and links to the new one', async () => {
    const res = await call('POST', '/api/admin/places/7/move-to/5', admin);
    expect(res.status).toBe(200);
    const old = await env.DB.prepare('SELECT status, dead_reason AS r, moved_to_place_id AS m FROM places WHERE id = 7').first();
    expect(old).toEqual({ status: 'dead', r: 'moved', m: 5 });
    expect((await call('POST', '/api/admin/places/5/move-to/5', admin)).status).toBe(400);
  });

  it('creates a chain and assigns a place to it', async () => {
    const c = await call('POST', '/api/admin/chains', admin, { name: 'Doner Point', cityId: 1 });
    const chain = (await c.json()) as { id: number };
    expect(c.status).toBe(201);
    await call('PATCH', '/api/admin/places/10', admin, { chainId: chain.id });
    const list = (await (await call('GET', '/api/admin/chains?city=lviv', admin)).json()) as { name: string; spots: number }[];
    expect(list.find((x) => x.name === 'Doner Point')).toMatchObject({ spots: 1 });
    expect((await call('DELETE', `/api/admin/chains/${chain.id}`, admin)).status).toBe(204);
    expect((await env.DB.prepare('SELECT chain_id AS c FROM places WHERE id = 10').first())!.c).toBeNull();
  });
});

describe('moderation', () => {
  const insert = (ip: string, dev: string, status: string) =>
    env.DB.prepare(
      `INSERT INTO ratings (place_id, stars, is_anonymous, weight, status, ip_hash, ip_prefix_hash, device_id, hold_reasons)
       VALUES (2, 1, 1, 0.5, ?, ?, 'pfx-mod', ?, 'hater') RETURNING id`,
    )
      .bind(status, ip, dev)
      .first<{ id: number }>();

  it('lists held reviews with hashed identity hints only', async () => {
    const r = await insert('iph-a', 'dev-a', 'held');
    const body = (await (await call('GET', '/api/admin/reviews?status=held', admin)).json()) as {
      items: { id: number; reasons: string[]; identity: { device: string } }[];
    };
    const item = body.items.find((i) => i.id === r!.id)!;
    expect(item.reasons).toEqual(['hater']);
    expect(item.identity.device).toBe('dev-a'.slice(0, 8));
  });

  it('approves a held review', async () => {
    const r = await insert('iph-b', 'dev-b', 'held');
    expect((await call('POST', `/api/admin/reviews/${r!.id}/approve`, admin)).status).toBe(200);
    expect((await env.DB.prepare('SELECT status FROM ratings WHERE id = ?').bind(r!.id).first())!.status).toBe('published');
  });

  it('hides everything from one identity', async () => {
    const a = await insert('iph-c', 'dev-c1', 'published');
    const b = await insert('iph-c', 'dev-c2', 'pending');
    const c = await insert('iph-x', 'dev-c1', 'held');
    const res = await call('POST', '/api/admin/reviews/hide-identity', admin, { ratingId: a!.id });
    expect(await res.json()).toEqual({ hidden: 3 });
    for (const r of [a, b, c]) expect((await env.DB.prepare('SELECT status FROM ratings WHERE id = ?').bind(r!.id).first())!.status).toBe('hidden');
  });

  it('bans by a rating identity and unbans', async () => {
    const r = await insert('iph-d', 'dev-d', 'held');
    const res = await call('POST', '/api/admin/bans', admin, { ratingId: r!.id, kind: 'device', days: 7, reason: 'spam' });
    expect(res.status).toBe(201);
    const ban = (await res.json()) as { id: number; valueHash: string; until: string };
    expect(ban.valueHash).toBe('dev-d');
    expect(Date.parse(ban.until)).toBeGreaterThan(Date.now() + 6 * 86400e3);
    expect((await call('DELETE', `/api/admin/bans/${ban.id}`, admin)).status).toBe(204);
  });
});

describe('sync & budget', () => {
  it('starts a sync run and lists it', async () => {
    const res = await call('POST', '/api/admin/sync', admin, { kind: 'discovery' });
    expect(res.status).toBe(202);
    const { runId } = (await res.json()) as { runId: number };
    const runs = (await (await call('GET', '/api/admin/sync-runs', admin)).json()) as { id: number; kind: string }[];
    expect(runs[0]).toMatchObject({ id: runId, kind: 'discovery' });
  });

  it('reports budget usage against caps', async () => {
    const body = (await (await call('GET', '/api/admin/budget', admin)).json()) as { usage: { sku: string; used: number; cap: number }[] };
    expect(body.usage.map((u) => u.sku)).toEqual(['places.text_search_ids', 'places.details_pro', 'places.details_enterprise_atmosphere', 'threads.search']);
    expect(body.usage.find((u) => u.sku === 'places.details_pro')).toMatchObject({ cap: 4800 }); // just under Google's 5 000 free Place Details Pro calls;
  });

  it('scans one chunk of a city on demand and reports progress for the next chunk', async () => {
    const res = await call('POST', '/api/admin/scan', admin, { city: 'lviv' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { runId: number; done: number; total: number; cursor: number; placesAdded: number; notes: string[] };
    expect(body).toMatchObject({ done: 0, placesAdded: 0, notes: ['google_not_configured'] }); // the test env has no Places key
    expect(body.total).toBeGreaterThan(400);
    const runs = (await (await call('GET', '/api/admin/sync-runs', admin)).json()) as { id: number; kind: string; finishedAt: string | null }[];
    expect(runs[0]).toMatchObject({ id: body.runId, kind: 'scan' });
    expect(runs[0]!.finishedAt).not.toBeNull();
  });

  it('pulls Google ratings for a chunk of places on demand and says how many are still unrated', async () => {
    const res = await call('POST', '/api/admin/ratings', admin, {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { runId: number; done: number; remaining: number; notes: string[] };
    expect(body).toMatchObject({ done: 0, notes: ['google_not_configured'] }); // the test env has no Places key
    expect(body.remaining).toBeGreaterThanOrEqual(0);
    const runs = (await (await call('GET', '/api/admin/sync-runs', admin)).json()) as { id: number; kind: string }[];
    expect(runs[0]).toMatchObject({ id: body.runId, kind: 'ratings' });
    expect((await call('POST', '/api/admin/ratings', user, {})).status).toBe(403);
  });

  it('refuses a scan for regular users and unknown cities', async () => {
    expect((await call('POST', '/api/admin/scan', user, { city: 'lviv' })).status).toBe(403);
    expect((await call('POST', '/api/admin/scan', admin, { city: 'atlantis' })).status).toBe(404);
  });
});

it('deduplicates voluntary city requests and restricts planning to admins',async()=>{
  const vote='/api/me/city-request', review='/api/admin/city-request';
  const list=async()=> (await (await call('GET','/api/admin/overview?city=lviv',admin)).json<any>()).cityRequests;
  const city={country:'CZ',city:' Praha '};
  expect((await call('PUT',vote,'',city)).status).toBe(401);
  expect((await call('PUT',vote,user,{...city,city:'<b>'})).status).toBe(400);
  for(const who of [user,user,admin]) expect((await call('PUT',vote,who,city)).status).toBe(200);
  expect(await list()).toEqual([{country:'CZ',cityKey:'praha',city:'Praha',votes:2,approved:null}]);
  const decision={country:'CZ',cityKey:'praha',approved:true};
  expect((await call('PUT',review,user,decision)).status).toBe(403);
  expect((await call('PUT',review,admin,decision)).status).toBe(204);
  expect((await list())[0].approved).toBe(1);
  expect(await (await call('PUT',vote,user,{country:'UA',city:'Львів'})).json()).toEqual({slug:'lviv'});
  expect((await list())[0].votes).toBe(1);
  expect((await call('DELETE',vote,admin)).status).toBe(204);
  expect(await list()).toEqual([]);
});
