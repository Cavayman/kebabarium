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
app.use('*', async (c, next) => {
  const url = new URL(c.req.url);
  if (c.env.ENVIRONMENT === 'production' && url.protocol === 'http:' && url.hostname === 'kebabarium.com') {
    url.protocol = 'https:';
    return c.redirect(url.href, 301);
  }
  await next();
});
// Matching static assets are served before the Worker. A missing module must
// never fall through to an HTML route, including under /admin and /r.
app.use('*', async (c,next)=>{
  if(!c.req.path.startsWith('/api/') && /\.(?:m?js|css|wasm|map)$/i.test(c.req.path)){
    return c.text('Asset not found',404,{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  }
  await next();
});
for (const route of ['/', '/lviv', '/sumy', '/cut', '/lviv/place/*', '/sumy/place/*', '/sitemap.xml', '/.well-known/ard.json',
  '/admin','/admin/*','/me','/groups','/r/*','/not-found']) app.get(route,discovery);

app.use('/api/*', apiSecurityHeaders, apiBodyLimit, csrfGuard);
// No session lookup or per-user rows. Only count events on the public domain.
app.post('/api/launch/:event', async (c) => {
  const event = c.req.param('event');
  if (event !== 'visit' && event !== 'play' && event !== 'batch') return c.body(null, 400);
  if (c.env.ENVIRONMENT === 'production' && new URL(c.req.url).hostname !== 'kebabarium.com')
    return c.body(null, 403);
  const source = c.req.header('X-KB-Source') ?? 'legacy';
  const channel = ['threads','threads-ads','instagram','telegram','facebook','ads','ai','search','direct','legacy'].includes(source) ? source : 'other';
  const keys = ['visit','play','place','near','create','join','return'];
  const actions = event === 'batch' ? (c.req.header('X-KB-Actions') ?? '').split(',') : [event];
  if (actions.length > keys.length || actions.some(a=>!keys.includes(a)) || new Set(actions).size!==actions.length)
    return c.body(null,400);
  const now=Date.now();
  const today=new Date(now).toISOString().slice(0,10);
  const yesterday=new Date(now-86400000).toISOString().slice(0,10);
  const day=event==='batch' && c.req.header('X-KB-Day')===yesterday ? yesterday : today;
  await c.env.DB.prepare(
    `INSERT INTO launch_channels(day,channel,visits,plays,opens,nearby,creates,joins,returns_next)
     VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(day,channel) DO UPDATE SET
     visits=visits+excluded.visits,
     plays=plays+excluded.plays,
     opens=opens+excluded.opens,
     nearby=nearby+excluded.nearby,
     creates=creates+excluded.creates,
     joins=joins+excluded.joins,
     returns_next=returns_next+excluded.returns_next`
  ).bind(day, channel, ...keys.map(k=>Number(actions.includes(k)))).run();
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

// Static assets are served first. Resolve newly activated city slugs without a redeploy.
app.get('/:city',discovery);
app.get('/:city/place/:id',discovery);
app.notFound(async (c) => {
  if(c.req.method==='GET' && /^\/[a-z][a-z0-9-]*(?:\/place\/\d+)?\/$/.test(c.req.path))return discovery(c);
  if (c.req.path.startsWith('/api/')) {
    return c.json({ error: { code: 'not_found', message: 'Not found' } }, 404);
  }
  if(c.env.ASSETS && ['GET','HEAD'].includes(c.req.method) && !/\.[^/]+$/.test(c.req.path)){
    // Angular handles dynamic city slugs and deep links, never missing files.
    const index=await c.env.ASSETS.fetch(new URL('/',c.req.url));
    const page=new Response(index.body,index);
    page.headers.set('Cache-Control','no-cache, no-transform');
    return page;
  }
  return c.text('Not found',404,{'Cache-Control':'no-store'});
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

/** Cron: every 10 min publish due anonymous reviews; every six hours run the sync (wrangler.jsonc triggers). */
async function scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
  if (controller.cron === '*/10 * * * *') {
    ctx.waitUntil(publishDue(env.DB));
    return;
  }
  if (controller.cron !== '0 */6 * * *') return;
  ctx.waitUntil(Promise.all([publishDue(env.DB), runSync(env.DB, env, 'all')]));
}

export default { fetch: app.fetch, scheduled } satisfies ExportedHandler<Env>;
