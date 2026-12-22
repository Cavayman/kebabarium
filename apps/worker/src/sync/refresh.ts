import type { Env } from '../env';
import { takeBudget } from './budget';
import { GoogleError, googlePlaces, SKU_DETAILS, type PlaceDetails } from './google';
import { DEFAULT_SETTINGS, type SearchSettings } from './settings';
import type { SyncStats } from './stats';

const DAY = 86400e3;

interface Target {
  id: number;
  cityId: number;
  googlePlaceId: string;
  status: string;
  deadReason: string | null;
}

/** Next status from Google's businessStatus, without overriding admin decisions (moved/admin/hidden). */
function nextStatus(t: Target, d: PlaceDetails): { status: string; deadReason: string | null } {
  if (t.status === 'hidden' || (t.status === 'dead' && t.deadReason !== 'google_closed')) return { status: t.status, deadReason: t.deadReason };
  switch (d.businessStatus) {
    case 'CLOSED_PERMANENTLY':
      return { status: 'dead', deadReason: 'google_closed' };
    case 'CLOSED_TEMPORARILY':
      return { status: 'closed_temp', deadReason: null };
    case 'OPERATIONAL':
      return { status: 'open', deadReason: null };
    default:
      return { status: t.status, deadReason: t.deadReason };
  }
}

/** Refreshes rating/status/reviews for the `limit` oldest-synced (never-synced first) places, then flags dead candidates (spec §8 steps 2–3). */
export async function runRefresh(
  db: D1Database,
  env: Env,
  stats: SyncStats,
  fetcher: typeof fetch = fetch,
  limit?: number,
  cfg: SearchSettings = DEFAULT_SETTINGS,
  pendingCity?: number,
): Promise<void> {
  if (!env.GOOGLE_PLACES_KEY) {
    stats.notes.push('google_not_configured');
  } else {
    const google = googlePlaces(env.GOOGLE_PLACES_KEY, fetcher);
    const { results } = await db
      .prepare(
        `SELECT id, city_id AS cityId, google_place_id AS googlePlaceId, status, dead_reason AS deadReason FROM places
         WHERE google_place_id IS NOT NULL AND status != 'hidden'
         ${pendingCity===undefined?'':'AND city_id=? AND google_last_synced_at IS NULL'}
         ORDER BY google_last_synced_at IS NOT NULL, google_last_synced_at, id LIMIT ?`,
      )
      .bind(...(pendingCity===undefined?[]:[pendingCity]),limit ?? cfg.refreshPerRun)
      .all<Target>();
    for (const t of results) {
      if (!(await takeBudget(db, SKU_DETAILS, cfg.caps[SKU_DETAILS] ?? 0))) {
        stats.notes.push(`budget_exhausted:${SKU_DETAILS}`);
        break;
      }
      stats.callsUsed++;
      let d: PlaceDetails;
      try {
        d = await google.details(t.googlePlaceId);
      } catch (e) {
        stats.errors.push(e instanceof GoogleError ? e.message : `refresh: ${String(e)}`);
        // Never retry the same place forever: push it to the back of the queue; a place Google no longer knows goes to admin review.
        const gone = e instanceof GoogleError && (e.status === 404 || e.status === 400);
        await db
          .prepare(`UPDATE places SET google_last_synced_at = ?, dead_candidate = CASE WHEN ? THEN 1 ELSE dead_candidate END WHERE id = ?`)
          .bind(new Date().toISOString(), gone ? 1 : 0, t.id)
          .run();
        if (e instanceof GoogleError && e.status >= 500) break;
        continue;
      }
      const next = nextStatus(t, d);
      if (next.status === 'dead' && t.status !== 'dead') stats.markedDead++;
      const now = new Date().toISOString();
      await db
        .prepare(
          `UPDATE places SET google_rating = ?, google_rating_count = ?, status = ?, dead_reason = ?, google_last_synced_at = ?,
             updated_at = ? WHERE id = ?`,
        )
        .bind(d.rating ?? null, d.userRatingCount ?? null, next.status, next.deadReason, now, now, t.id)
        .run();
      stats.placesUpdated++;
      for (const r of (d.reviews ?? []).slice(0, 5)) {
        const res = await db
          .prepare(
            `INSERT OR IGNORE INTO external_reviews (city_id, place_id, source, external_id, author, author_url, text, stars, url, published_at)
             VALUES (?, ?, 'google', ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            t.cityId,
            t.id,
            r.name,
            r.authorAttribution?.displayName ?? 'Google',
            r.authorAttribution?.uri ?? null,
            r.text?.text ?? r.originalText?.text ?? null,
            r.rating ?? null,
            r.googleMapsUri ?? null,
            r.publishTime ?? now,
          )
          .run();
        stats.externalAdded += res.meta.changes ?? 0;
      }
    }
  }
  if(pendingCity===undefined) await flagDeadCandidates(db, new Date(), cfg);
}

/** Not seen by discovery for 30 days and no rating activity for 180 days → admin review queue (never auto-hidden). */
export async function flagDeadCandidates(db: D1Database, now = new Date(), cfg: SearchSettings = DEFAULT_SETTINGS): Promise<void> {
  const seen = new Date(now.getTime() - cfg.deadNotSeenDays * DAY).toISOString();
  const active = new Date(now.getTime() - cfg.deadNoActivityDays * DAY).toISOString();
  await db
    .prepare(
      `UPDATE places SET dead_candidate = 1
       WHERE status = 'open' AND dead_candidate = 0 AND last_seen_at IS NOT NULL AND last_seen_at < ?1
         AND NOT EXISTS (SELECT 1 FROM ratings r WHERE r.place_id = places.id AND (r.created_at > ?2 OR r.updated_at > ?2))
         AND NOT EXISTS (SELECT 1 FROM external_reviews e WHERE e.place_id = places.id AND e.published_at > ?2)`,
    )
    .bind(seen, active)
    .run();
}
