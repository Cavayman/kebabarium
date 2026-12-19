import { Hono } from 'hono';
import { discovery } from './discovery';
import { HTTPException } from 'hono/http-exception';
import type { AppEnv, Env } from './env';
import { ApiError } from './errors';
import { publishDue } from './services/publisher';
import { runSync } from './sync/run';
import { csrfGuard, withUser } from './auth/middleware';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { chatRoutes } from './routes/chat';
import { groupRoutes } from './routes/groups';
import { playerRoutes, grillTag } from './routes/player';
import { mapRoutes, publicRoutes } from './routes/public';
import { reviewRoutes } from './routes/reviews';
import { apiBodyLimit, apiSecurityHeaders } from './security';

export type { AppEnv } from './env';

export const app = new Hono<AppEnv>();
for (const route of ['/', '/lviv', '/sumy', '/cut', '/lviv/place/*', '/sumy/place/*', '/sitemap.xml', '/.well-known/ard.json',
  '/admin','/admin/*','/me','/groups','/r/*','/not-found']) app.get(route,discovery);

app.use('/api/*', apiSecurityHeaders, apiBodyLimit, csrfGuard);
// No session lookup or per-user rows. Only count events on the public domain.
app.post('/api/launch/:event', async (c) => {
  const event = c.req.param('event');
  if (event !== 'visit' && event !== 'play') return c.body(null, 400);
  if (c.env.ENVIRONMENT === 'production' && new URL(c.req.url).hostname !== 'kebabarium.com')
    return c.body(null, 403);
  const source = c.req.header('X-KB-Source') ?? 'legacy';
  const channel = ['threads','threads-ads','instagram','telegram','facebook','ads','ai','search','direct','legacy'].includes(source) ? source : 'other';
  const play = Number(event === 'play');
  await c.env.DB.prepare(
    "INSERT INTO launch_channels(day, channel, visits, plays) VALUES(date('now'), ?, ?, ?) ON CONFLICT(day,channel) DO UPDATE SET visits=visits+excluded.visits, plays=plays+excluded.plays"
  ).bind(channel, 1-play, play).run();
  return c.body(null, 204);
});
// Shared cache: no guest nicknames, Google names, IDs or viewer-specific fields.
app.get('/api/grill/top', async (c) => {
  const key = new Request(new URL('/api/grill/top?v=2', c.req.url));
  const cache = caches.default;
  const hit = await cache.match(key);
  if (hit) return new Response(hit.body, hit);
  const { results } = await c.env.DB.prepare(
    `SELECT p.user_id,p.cuts,p.skin,CASE WHEN u.google_sub NOT LIKE 'guest:%' AND u.hide_from_leaderboard=0 THEN u.nickname END AS nick
     FROM players p INDEXED BY grill_top JOIN users u ON u.id=p.user_id
     WHERE p.cuts>0 AND (u.hide_from_leaderboard=0 OR u.google_sub LIKE 'guest:%')
     ORDER BY p.cuts DESC,p.user_id LIMIT 50`,
  ).all<{ user_id: number; nick: string | null; cuts: number; skin: number }>();
  const scores = await Promise.all(
    results.map(async ({ user_id, ...r }) => ({ ...r, tag: await grillTag(c.env.IP_HASH_SECRET, user_id) })),
  );
  const response = c.json({ results: scores, at: Date.now() }, 200, { 'Cache-Control': 'public, max-age=30' });
  c.executionCtx.waitUntil(cache.put(key, response.clone()));
  return response;
});
app.route('/api', mapRoutes);
app.use('/api/*', withUser);
app.get('/api/health', (c) => c.json({ ok: true, env: c.env.ENVIRONMENT }));
app.route('/api', publicRoutes);
app.route('/api', authRoutes);
app.route('/api', reviewRoutes);
app.route('/api', chatRoutes);
app.route('/api', groupRoutes);
app.route('/api', playerRoutes);
app.route('/api', adminRoutes);

app.notFound((c) => {
  if (c.req.path.startsWith('/api/')) {
    return c.json({ error: { code: 'not_found', message: 'Not found' } }, 404);
  }
  return c.env.ASSETS ? c.env.ASSETS.fetch(c.req.raw) : c.text('Not found', 404);
});

app.onError((err, c) => {
  if (err instanceof ApiError) {
    return c.json({ error: { code: err.code, message: err.message, ...err.extra } }, err.status);
  }
  if (err instanceof HTTPException) {
    return c.json({ error: { code: 'http_error', message: err.message } }, err.status);
  }
  console.log(JSON.stringify({ level: 'error', msg: 'unhandled', path: c.req.path, error: String(err) }));
  const message = c.env.ENVIRONMENT === 'production' ? 'Internal error' : String(err);
  return c.json({ error: { code: 'internal', message } }, 500);
});

/** Cron: every 10 min publish due anonymous reviews; hourly run the sync (wrangler.jsonc triggers). */
async function scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
  if (controller.cron === '*/10 * * * *') {
    ctx.waitUntil(publishDue(env.DB));
    return;
  }
  ctx.waitUntil(Promise.all([publishDue(env.DB), runSync(env.DB, env, 'all')]));
}

export default { fetch: app.fetch, scheduled } satisfies ExportedHandler<Env>;
