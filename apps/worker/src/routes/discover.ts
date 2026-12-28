import { Hono } from 'hono';
import { z } from 'zod';
import {
  catalogMatches,
  cleanFacts,
  discoveryCities,
  insideCity,
  sourceKey,
  validReviewLink,
  type CatalogEntry,
} from '@kebabarium/shared';
import { takeBudget } from '../sync/budget';
import { SKU_SEARCH } from '../sync/google';
import { loadSettings } from '../sync/settings';
import { compareGoogle } from '../sync/discovery-comparison';
import { getCityBySlug } from '../db/cities';
import type { AppEnv } from '../env';
import { ApiError } from '../errors';
import { body } from '../validate';
import { normalizeName } from '../sync/chains';
import { districtOf } from '../sync/districts';
import { findOsm, findWikidata } from '../sync/open-sources';
import { findAllThePlaces } from '../sync/alltheplaces';
import { invalidateMap } from './public';

// Mounted under requireAdmin. Searching never writes candidates or changes a place.
export const discover = new Hono<AppEnv>();
async function cityFor(db: D1Database, slug: string) {
  const city = await getCityBySlug(db, slug);
  if (!city) {
    const preview = discoveryCities.find((p) => p.slug === slug);
    if (preview) return preview;
  }
  if (!city?.active) throw new ApiError(404, 'city_not_found');
  return city;
}
async function catalog(db: D1Database, id: number) {
  return (
    await db
      .prepare(
        `SELECT id,name,address,lat,lng,status,discovery_key AS sourceKey,
          (SELECT group_concat(source || ':' || ref) FROM place_sources WHERE place_id=places.id) AS confirmed
         FROM places WHERE city_id=?`,
      )
      .bind(id)
      .all<CatalogEntry>()
  ).results;
}
discover.get('/catalog', async (c) => {
  const city = await cityFor(c.env.DB, c.req.query('city') ?? '');
  return c.json(await catalog(c.env.DB, city.id), 200, { 'Cache-Control': 'no-store' });
});
discover.get('/sample', async (c) => {
  const city = await cityFor(c.env.DB, c.req.query('city') ?? '');
  const sample = await c.env.DB.prepare('SELECT sample FROM discovery_samples WHERE slug=?')
    .bind(city.slug)
    .first<string>('sample');
  return new Response(sample ?? 'null', {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
});
discover.post('/compare', async (c) => {
  const { city: slug } = await body(c, z.object({ city: z.string() }));
  const city = await cityFor(c.env.DB, slug);
  if (!c.env.GOOGLE_PLACES_KEY) throw new ApiError(503, 'google_not_configured');
  const cfg = await loadSettings(c.env.DB);
  try {
    const stats = await compareGoogle(city.bbox, c.env.GOOGLE_PLACES_KEY, async () => {
      if (!(await takeBudget(c.env.DB, SKU_SEARCH, cfg.caps[SKU_SEARCH] ?? 0)))
        throw new ApiError(429, 'budget_exhausted');
    });
    return c.json(stats, 200, { 'Cache-Control': 'no-store' });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(503, 'scanner_unavailable');
  }
});
discover.post('/search', async (c) => {
  const q = await body(
    c,
    z.object({
      city: z.string(),
      source: z.enum(['osm', 'wikidata', 'alltheplaces']),
      brands: z.array(z.string().trim().min(3).max(40)).max(48).optional(),
    }),
  );
  const city = await cityFor(c.env.DB, q.city);
  try {
    if (q.source === 'alltheplaces')
      return c.json(await findAllThePlaces(city.bbox, q.brands), 200, { 'Cache-Control': 'no-store' });
    if (q.source === 'wikidata') return c.json(await findWikidata(city.bbox, q.brands));
    // Cache public OSM hits only, never catalogue rows or match decisions.
    const key = new URL('/_cache/osm/v1/' + city.bbox.join(','), c.req.url);
    if (q.brands) key.searchParams.set('expanded', JSON.stringify(q.brands));
    const cache = caches.default;
    const cached = await cache.match(key.href).catch(() => undefined);
    const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };
    const age = Date.now() - Number(cached?.headers.get('X-Scanned-At'));
    if (cached && age < 3600000)
      return new Response(cached.body, { headers: { ...headers, 'X-OSM-Cache': 'HIT' } });
    const hits = await findOsm(city.bbox, c.env.OVERPASS_URL, q.brands).catch(() => null);
    if (!hits && cached && age < 86400000)
      return new Response(cached.body, { headers: { ...headers, 'X-OSM-Cache': 'STALE' } });
    if (!hits) throw Error('OSM unavailable');
    const data = JSON.stringify(hits);
    const save = new Response(data, {
      headers: { 'Cache-Control': 'public, max-age=86400', 'X-Scanned-At': String(Date.now()) },
    });
    c.executionCtx.waitUntil(cache.put(key.href, save).catch(() => undefined));
    return new Response(data, { headers: { ...headers, 'X-OSM-Cache': 'MISS' } });
  } catch {
    throw new ApiError(503, 'scanner_unavailable');
  }
});

type Candidate = z.infer<typeof confirmed>['candidate'];
/** Records which open-data entry confirms a place, together with the hours and contacts it states. */
function confirmSource(db: D1Database, placeId: number, hit: Candidate, reviewer: number) {
  const facts = cleanFacts(hit.facts ?? {});
  // A record belongs to one place. Confirming it again for the same place refreshes its details.
  return db
    .prepare(
      `INSERT INTO place_sources (place_id, source, ref, version, hours, phone, website, social, reviewed_by, reviewed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (source, ref) DO UPDATE SET version = excluded.version, hours = excluded.hours, phone = excluded.phone,
         website = excluded.website, social = excluded.social, reviewed_by = excluded.reviewed_by, reviewed_at = excluded.reviewed_at
       WHERE place_sources.place_id = excluded.place_id
       RETURNING id`,
    )
    .bind(placeId, hit.source, hit.ref, hit.version ?? null, facts?.hours ?? null, facts?.phone ?? null,
      facts?.website ?? null, facts?.social ?? null, reviewer, new Date().toISOString());
}

const confirmed = z.object({
  activate: z.boolean().optional(),
  city: z.string().min(1).max(64),
  reviewed: z.literal(true),
  evidence: z.string().trim().min(3).max(300),
  reviewUrl: z.string().trim().max(500).refine(validReviewLink).optional(),
  neighbors: z.array(z.number().int().positive()).max(200),
  candidate: z
    .object({
      name: z.string().trim().min(1).max(120),
      address: z.string().trim().max(500).nullable(),
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      category: z.string().max(300),
      source: z.enum(['osm', 'wikidata', 'overture', 'foursquare', 'alltheplaces']),
      ref: z.string().min(1).max(64),
      version: z.string().max(50).optional(),
      refreshed: z.iso.date().optional(),
      datasets: z.array(z.string().max(80)).max(20).optional(),
      facts: z
        .object({
          hours: z.string().max(200).optional(),
          phone: z.string().max(40).optional(),
          website: z.string().max(300).optional(),
          social: z.string().max(300).optional(),
        })
        .optional(),
    })
    .refine((hit) => {
      if (hit.source === 'osm') return /^(node|way|relation)\/[1-9]\d*$/.test(hit.ref);
      if (hit.source === 'wikidata') return /^Q[1-9]\d*$/.test(hit.ref);
      if (hit.source === 'alltheplaces')
        return (
          /^[a-f0-9]{64}$/.test(hit.ref) &&
          /^\d{4}(-\d\d){5}$/.test(hit.version ?? '') &&
          !!hit.datasets?.length
        );
      if (hit.source === 'foursquare')
        return /^[a-f0-9]{24}$/.test(hit.ref) && z.iso.date().safeParse(hit.version).success;
      return (
        z.uuid().safeParse(hit.ref).success &&
        /^\d{4}-\d\d-\d\d\.\d+$/.test(hit.version ?? '') &&
        !!hit.datasets?.length
      );
    }),
});
discover.post('/add', async (c) => {
  const { city: slug, candidate: hit, evidence, neighbors, activate, reviewUrl } = await body(c, confirmed);
  const db = c.env.DB;
  const city = await cityFor(db, slug);
  const norm = normalizeName(hit.name);
  if (!norm || !insideCity(city.bbox, hit)) throw new ApiError(400, 'validation_error');
  const entries = await catalog(db, city.id);
  const matches = catalogMatches(hit, entries);
  if (matches.some((m) => m.duplicate)) throw new ApiError(409, 'duplicate');
  if (matches.some((m) => !neighbors.includes(m.place.id))) throw new ApiError(409, 'catalog_changed');
  const key = sourceKey(hit);
  const review = JSON.stringify({
    reviewer: c.get('user')!.id,
    at: new Date().toISOString(),
    evidence,
    reviewUrl,
    version: hit.version,
    refreshed: hit.refreshed,
    datasets: hit.datasets,
    category: hit.category,
    neighbors: matches.map((m) => m.place.id),
  });
  if ('center' in city) {
    if (!activate) throw new ApiError(409, 'activation_required');
    // Either publish both records or neither. A concurrent activation or a reused source rolls back the batch.
    const result = await db
      .batch<{ id: number }>([
        db
          .prepare(
            'INSERT INTO cities(slug,name,name_en,country,center_lat,center_lng,zoom,bbox_json) VALUES(?,?,?,?,?,?,?,?) RETURNING id',
          )
          .bind(
            slug,
            city.name,
            city.nameEn,
            city.country,
            city.center.lat,
            city.center.lng,
            city.zoom,
            JSON.stringify(city.bbox),
          ),
        db
          .prepare(
            "INSERT INTO places(city_id,name,norm_name,address,lat,lng,district,status,discovery_key,discovery_review) VALUES((SELECT id FROM cities WHERE slug=?),?,?,?,?,?,?,'open',?,?) RETURNING id",
          )
          .bind(
            slug,
            hit.name,
            norm,
            hit.address || null,
            hit.lat,
            hit.lng,
            districtOf(slug, hit.lat, hit.lng),
            key,
            review,
          ),
      ])
      .catch((error) => {
        if (String(error).includes('UNIQUE')) throw new ApiError(409, 'catalog_changed');
        throw error;
      });
    const id = Number(result[1]!.results[0]!.id);
    await confirmSource(db, id, hit, c.get('user')!.id).run();
    c.executionCtx.waitUntil(invalidateMap(c, String(id)));
    return c.json(
      {
        id,
        cityId: Number(result[0]!.results[0]!.id),
        name: hit.name,
        lat: hit.lat,
        lng: hit.lng,
        address: hit.address || null,
        status: 'open',
        sourceKey: key,
      },
      201,
    );
  }
  // The conditional insert also catches another administrator adding a branch
  // after our read. A source reference can only be claimed once across all cities.
  const row = await db
    .prepare(
      `INSERT INTO places
    (city_id,name,norm_name,address,lat,lng,district,status,discovery_key,discovery_review)
    SELECT ?,?,?,?,?,?,?,'open',?,?
    WHERE (SELECT COUNT(*) FROM places WHERE city_id=?)=?
      AND EXISTS(SELECT 1 FROM cities WHERE id=? AND active=1)
    ON CONFLICT DO NOTHING RETURNING id`,
    )
    .bind(
      city.id,
      hit.name,
      norm,
      hit.address || null,
      hit.lat,
      hit.lng,
      districtOf(slug, hit.lat, hit.lng),
      key,
      review,
      city.id,
      entries.length,
      city.id,
    )
    .first<{ id: number }>();
  if (!row) throw new ApiError(409, 'catalog_changed');
  await confirmSource(db, row.id, hit, c.get('user')!.id).run();
  c.executionCtx.waitUntil(invalidateMap(c, String(row.id)));
  return c.json(
    {
      id: row.id,
      name: hit.name,
      lat: hit.lat,
      lng: hit.lng,
      address: hit.address || null,
      status: 'open',
      sourceKey: key,
    },
    201,
  );
});

discover.post('/confirm', async (c) => {
  const q = await body(
    c,
    z.object({ city: z.string().min(1).max(64), placeId: z.number().int().positive(), candidate: confirmed.shape.candidate }),
  );
  const db = c.env.DB;
  const city = await cityFor(db, q.city);
  // Only a record that the matching rules put next to this very place can confirm it.
  const match = catalogMatches(q.candidate, await catalog(db, city.id)).find((m) => m.place.id === q.placeId);
  if (!match || match.kind === 'conflict') throw new ApiError(409, 'not_matching');
  const row = await confirmSource(db, q.placeId, q.candidate, c.get('user')!.id).first();
  if (!row) throw new ApiError(409, 'source_taken');
  c.executionCtx.waitUntil(invalidateMap(c, String(q.placeId)));
  return c.json({ placeId: q.placeId, key: sourceKey(q.candidate) });
});
