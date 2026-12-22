import type { City, LeaderboardKind, ReviewSource, RuntimeConfig } from '@kebabarium/shared';
import { Hono, type Context } from 'hono';
import { getCityBySlug, listCities, type CityRow } from '../db/cities';
import { ApiError } from '../errors';
import type { AppEnv } from '../env';
import { loadFeed } from '../services/feed';
import { findNear, RADII, type Radius } from '../services/geo';
import { loadLeaderboard, loadRankedPlaces } from '../services/leaderboard';
import { loadPlaceDetail } from '../services/places';
import { loadStats } from '../services/stats';
import { viewerOf } from '../viewer';

// Only these viewer-independent responses can be shared before session lookup.
export const mapRoutes = new Hono<AppEnv>();
export const publicRoutes = new Hono<AppEnv>();

const CACHE_30 = 'public, max-age=30';
const KINDS: LeaderboardKind[] = ['spots', 'chains', 'districts', 'tasters'];
const SOURCES: Array<'all' | ReviewSource> = ['all', 'ours', 'google', 'threads'];

async function city(c: Context<AppEnv>): Promise<CityRow> {
  const row = await getCityBySlug(c.env.DB, c.req.param('slug')!);
  if (!row || !row.active) throw new ApiError(404, 'city_not_found', 'City not found');
  return row;
}

function num(v: string | undefined, name: string): number {
  const n = Number(v);
  if (v == null || v === '' || !Number.isFinite(n)) throw new ApiError(400, 'validation_error', `Invalid ${name}`);
  return n;
}

const CLIENT_ID_RE = /^[\w-]+\.apps\.googleusercontent\.com$/;

publicRoutes.get('/config', (c) => {
  const e = c.env;
  const body: RuntimeConfig = {
    mapsBrowserKey: e.GOOGLE_MAPS_BROWSER_KEY ?? null,
    mapId: e.GOOGLE_MAP_ID ?? null,
    allowGuestReviews: e.ENVIRONMENT === 'dev',
    turnstileSiteKey: e.ENVIRONMENT === 'dev' ? e.TURNSTILE_SITE_KEY ?? null : null,
    // only ever expose something shaped like a client id (guards against a secret pasted into the wrong variable)
    googleClientId: CLIENT_ID_RE.test(e.GOOGLE_OAUTH_CLIENT_ID ?? '') ? e.GOOGLE_OAUTH_CLIENT_ID! : null,
    // Google content may only be shown on a Google map: the open map is allowed only while no Google key exists at all.
    mapProvider: e.GOOGLE_MAPS_BROWSER_KEY || e.GOOGLE_PLACES_KEY ? 'google' : 'maplibre',
  };
  return c.json(body, 200, { 'Cache-Control': 'public, max-age=300' });
});

publicRoutes.get('/cities', async (c) => {
  const cities = await listCities(c.env.DB);
  const counts = await c.env.DB.prepare(
    `SELECT city_id AS id, COUNT(*) AS n FROM places WHERE status != 'hidden' GROUP BY city_id`,
  ).all<{ id: number; n: number }>();
  const byId = new Map(counts.results.map((r) => [r.id, r.n]));
  const body: City[] = cities.map((x) => ({
    id: x.id,
    slug: x.slug,
    country: x.country,
    name: x.name,
    nameEn: x.nameEn,
    center: { lat: x.centerLat, lng: x.centerLng },
    zoom: x.zoom,
    bbox: x.bbox,
    spots: byId.get(x.id) ?? 0,
  }));
  return c.json(body, 200, { 'Cache-Control': CACHE_30 });
});

function mapKey(url: string, slug: string, resource: string) {
  return new Request(new URL('/api/__map/v1/' + resource + '?city=' + encodeURIComponent(slug), url));
}

export async function invalidateMap(c: Context<AppEnv>, placeId: string) {
  const slug = await c.env.DB.prepare('SELECT c.slug FROM cities c JOIN places p ON p.city_id=c.id WHERE p.id=?')
    .bind(placeId).first<string>('slug');
  if (!slug) return;
  const resources = ['places', 'stats', 'leaderboard/spots', 'leaderboard/chains', 'leaderboard/districts'];
  await Promise.all(resources.map(resource => caches.default.delete(mapKey(c.req.url, slug, resource))));
}

async function cachedMap(c: Context<AppEnv>, resource: string, load: () => Promise<unknown>) {
  const key = mapKey(c.req.url, c.req.param('slug')!, resource);
  const refresh = c.req.header('X-Map-Refresh') === '1';
  const cache = caches.default;
  if (!refresh) {
    const hit = await cache.match(key).catch(() => undefined);
    if (hit) {
      const response = new Response(hit.body, hit);
      response.headers.set('X-Map-Cache','HIT');
      return response;
    }
  }
  const data = await load();
  const response = c.body(JSON.stringify(data), 200, { 'Content-Type': 'application/json; charset=UTF-8', 'Cache-Control': CACHE_30, 'X-Map-Cache': refresh ? 'REFRESH' : 'MISS' });
  const write = cache.put(key, response.clone()).catch(() => undefined);
  try { c.executionCtx.waitUntil(write); }
  catch { await write; } // Direct Hono requests can run without an execution context.
  return response;
}

mapRoutes.get('/cities/:slug/places', async (c) => {
  return cachedMap(c,'places', async () => {
    const places = await loadRankedPlaces(c.env.DB, (await city(c)).id);
    return places.map(p => p.summary);
  });
});

mapRoutes.get('/cities/:slug/stats', async (c) => {
  return cachedMap(c,'stats', async () => loadStats(c.env.DB, await city(c)));
});

publicRoutes.get('/cities/:slug/leaderboard', async (c) => {
  const kind = (c.req.query('kind') ?? 'spots') as LeaderboardKind;
  if (!KINDS.includes(kind)) throw new ApiError(400, 'validation_error', 'Invalid kind');
  const load = async () => loadLeaderboard(c.env.DB, (await city(c)).id, kind);
  if (kind === 'tasters') return c.json(await load(), 200, { 'Cache-Control': 'no-store' });
  return cachedMap(c, 'leaderboard/'+kind, load);
});

publicRoutes.get('/cities/:slug/feed', async (c) => {
  const source = (c.req.query('source') ?? 'all') as 'all' | ReviewSource;
  if (!SOURCES.includes(source)) throw new ApiError(400, 'validation_error', 'Invalid source');
  const since = c.req.query('since');
  if (since && Number.isNaN(Date.parse(since))) throw new ApiError(400, 'validation_error', 'Invalid since');
  const limit = Math.min(50, Math.max(1, Number(c.req.query('limit') ?? 30) || 30));
  const feed = await loadFeed(c.env.DB, (await city(c)).id, { since, source, limit }, await viewerOf(c));
  return c.json(feed, 200, { 'Cache-Control': 'no-store' });
});

publicRoutes.get('/places/near', async (c) => {
  const lat = num(c.req.query('lat'), 'lat');
  const lng = num(c.req.query('lng'), 'lng');
  const rq = c.req.query('r');
  let r: Radius | undefined;
  if (rq != null) {
    r = Number(rq) as Radius;
    if (!RADII.includes(r)) throw new ApiError(400, 'validation_error', 'Invalid r');
  }
  return c.json(await findNear(c.env.DB, { lat, lng }, r), 200, { 'Cache-Control': 'no-store' });
});

publicRoutes.get('/places/:id', async (c) => {
  const id = num(c.req.param('id'), 'id');
  const limit = Math.min(50, Math.max(1, Math.floor(Number(c.req.query('limit') ?? 5)) || 5));
  const offset = Math.max(0, Math.floor(num(c.req.query('offset') ?? '0', 'offset')));
  if (!Number.isSafeInteger(offset)) throw new ApiError(400, 'validation_error', 'Invalid offset');
  const detail = await loadPlaceDetail(c.env.DB, id, await viewerOf(c), limit, offset);
  if (!detail) throw new ApiError(404, 'place_not_found', 'Place not found');
  return c.json(detail, 200, { 'Cache-Control': 'no-store' });
});
