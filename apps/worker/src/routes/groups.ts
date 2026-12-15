import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { isBanned } from '../abuse/rules';
import { identity } from '../abuse/identity';
import { requireUser, requireAdmin } from '../auth/middleware';
import type { AppEnv } from '../env';
import { ApiError } from '../errors';
import { body } from '../validate';
import { CHAT_AUTHOR_SQL } from './chat';

export const groupRoutes = new Hono<AppEnv>();
const name = z.string().trim().min(2).max(48);
const missing = () => new ApiError(404, 'group_unavailable');
const summary = `SELECT g.id,g.name,g.locked,g.owner_id AS ownerId,
 (SELECT count(*) FROM friend_members WHERE group_id=g.id) AS members
 FROM friend_groups g`;

groupRoutes.use('/groups/*', requireUser, async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  if (c.req.method !== 'GET' && c.req.method !== 'DELETE' && (await isBanned(c.env.DB, await identity(c))))
    throw new ApiError(403, 'banned');
  await next();
});

async function access(c: Context<AppEnv>, ownerOnly = false) {
  const user = c.get('user')!.id;
  const g = await c.env.DB.prepare(
    `SELECT g.id,g.owner_id,g.locked FROM friend_groups g
    JOIN friend_members m ON m.group_id=g.id WHERE m.user_id=? AND g.id=?`,
  )
    .bind(user, c.req.param('id'))
    .first<{ id: string; owner_id: number; locked: number }>();
  if (!g || (g.locked && c.req.method !== 'DELETE')) throw missing();
  const owner = g.owner_id === user;
  if (ownerOnly && !owner) throw new ApiError(403, 'owner_only');
  return { id: g.id, user, owner };
}

groupRoutes.get('/groups', async (c) => {
  const user = c.get('user')!.id;
  const rows = await c.env.DB.prepare(
    summary + ' JOIN friend_members m ON m.group_id=g.id WHERE m.user_id=? ORDER BY g.name',
  )
    .bind(user)
    .all();
  return c.json(rows.results);
});

groupRoutes.post('/groups', async (c) => {
  const { name: title } = await body(c, z.object({ name }));
  const user = c.get('user')!.id,
    db = c.env.DB,
    id = crypto.randomUUID();
  const [created] = await db.batch([
    db
      .prepare(
        `INSERT INTO friend_groups(id,name,owner_id,invite)
      SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM friend_groups WHERE owner_id=?)<30`,
      )
      .bind(id, title, user, crypto.randomUUID(), user),
    db.prepare('INSERT INTO friend_members SELECT id,owner_id FROM friend_groups WHERE id=?').bind(id),
  ]);
  if (!created?.meta.changes) throw new ApiError(429, 'group_limit');
  return c.json({ id }, 201);
});

groupRoutes.post('/groups/join', async (c) => {
  const { invite } = await body(c, z.object({ invite: z.string().uuid() }));
  const user = c.get('user')!.id,
    db = c.env.DB;
  const [, result] = await db.batch([
    db
      .prepare('INSERT OR IGNORE INTO friend_members SELECT id,? FROM friend_groups WHERE invite=? AND locked=0')
      .bind(user, invite),
    db.prepare('SELECT id FROM friend_groups WHERE invite=? AND locked=0').bind(invite),
  ]);
  if (!result?.results[0]) throw missing();
  return c.json(result.results[0]);
});

groupRoutes.get('/groups/:id', async (c) => {
  const { id, owner } = await access(c);
  const db = c.env.DB;
  const [members, posts] = await db.batch([
    db
      .prepare(
        `SELECT u.id,COALESCE(${CHAT_AUTHOR_SQL},'№'||u.id) AS name FROM friend_members m JOIN users u ON m.user_id=u.id WHERE group_id=? ORDER BY u.id`,
      )
      .bind(id),
    db
      .prepare(
        `SELECT b.id,b.user_id AS userId,b.place_id AS placeId,b.stars,b.note,b.updated_at AS updatedAt,
      p.name,p.address,c.slug AS city FROM friend_posts b JOIN places p ON b.place_id=p.id JOIN cities c ON c.id=p.city_id
      WHERE b.group_id=? AND p.status!='hidden' AND c.active=1 ORDER BY b.updated_at DESC,b.id DESC`,
      )
      .bind(id),
  ]);
  const invite = owner
    ? await db.prepare('SELECT invite FROM friend_groups WHERE id=?').bind(id).first<string>('invite')
    : null;
  return c.json({ members: members!.results, posts: posts!.results, invite });
});

groupRoutes.put('/groups/:id/posts', async (c) => {
  const { id, user } = await access(c);
  const input = await body(
    c,
    z.object({
      placeId: z.number().int().positive(),
      stars: z.number().int().min(1).max(5).nullable(),
      note: z.string().trim().max(280),
    }),
  );
  const r = await c.env.DB.prepare(
    `INSERT INTO friend_posts(group_id,user_id,place_id,stars,note)
    SELECT ?,?,p.id,?,? FROM places p JOIN cities c ON c.id=p.city_id
    WHERE p.id=? AND p.status!='hidden' AND c.active=1
    ON CONFLICT(group_id,user_id,place_id) DO UPDATE SET stars=excluded.stars,note=excluded.note,updated_at=CURRENT_TIMESTAMP`,
  )
    .bind(id, user, input.stars, input.note, input.placeId)
    .run();
  if (!r.meta.changes) throw new ApiError(404, 'place_not_found');
  return c.json({ ok: true });
});

groupRoutes.delete('/groups/:id/posts/:post', async (c) => {
  const { id, user, owner } = await access(c);
  const r = await c.env.DB.prepare('DELETE FROM friend_posts WHERE group_id=? AND id=? AND (user_id=? OR ?=1)')
    .bind(id, c.req.param('post'), user, Number(owner))
    .run();
  if (!r.meta.changes) throw missing();
  return c.json({ ok: true });
});

groupRoutes.patch('/groups/:id', async (c) => {
  const { id } = await access(c, true);
  const input = await body(c, z.union([z.object({ name }), z.object({ rotate: z.literal(true) })]));
  await c.env.DB.prepare(
    'name' in input ? 'UPDATE friend_groups SET name=? WHERE id=?' : 'UPDATE friend_groups SET invite=? WHERE id=?',
  )
    .bind('name' in input ? input.name : crypto.randomUUID(), id)
    .run();
  return c.json({ ok: true });
});

groupRoutes.delete('/groups/:id/members/:user', async (c) => {
  const { id, user, owner } = await access(c);
  const target = Number(c.req.param('user'));
  if (!Number.isSafeInteger(target) || (owner ? target === user : target !== user))
    throw new ApiError(403, 'invalid_member');
  const db = c.env.DB;
  const remove = db.prepare('DELETE FROM friend_members WHERE group_id=? AND user_id=?').bind(id, target);
  if (owner)
    await db.batch([remove, db.prepare('UPDATE friend_groups SET invite=? WHERE id=?').bind(crypto.randomUUID(), id)]);
  else await remove.run();
  return c.json({ ok: true });
});

// Moderators can pause groups without reading private boards or seeing invite codes.
groupRoutes.get('/admin/groups', requireAdmin, async (c) => {
  return c.json((await c.env.DB.prepare(summary + ' ORDER BY g.name').all()).results, 200, {
    'Cache-Control': 'no-store',
  });
});
groupRoutes.patch('/admin/groups/:id', requireAdmin, async (c) => {
  const { locked } = await body(c, z.object({ locked: z.boolean() }));
  const r = await c.env.DB.prepare('UPDATE friend_groups SET locked=? WHERE id=?')
    .bind(Number(locked), c.req.param('id'))
    .run();
  if (!r.meta.changes) throw missing();
  return c.json({ ok: true });
});
