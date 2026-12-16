import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { isBanned } from '../abuse/rules';
import { identity } from '../abuse/identity';
import { requireAdmin } from '../auth/middleware';
import { requirePlayer } from './player';
import type { AppEnv } from '../env';
import { ApiError } from '../errors';
import { body } from '../validate';
import { CHAT_AUTHOR_SQL } from './chat';

export const groupRoutes = new Hono<AppEnv>();
const name = z.string().trim().min(2).max(48);
const missing = () => new ApiError(404, 'group_unavailable');
const summary = `SELECT g.id,g.name,g.slug,g.locked,g.owner_id AS ownerId,
 (SELECT count(*) FROM friend_members WHERE group_id=g.id) AS members
 FROM friend_groups g`;

groupRoutes.use('/groups/*', requirePlayer, async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  if (c.req.method !== 'GET' && c.req.method !== 'DELETE' && (await isBanned(c.env.DB, await identity(c))))
    throw new ApiError(403, 'banned');
  await next();
});

export async function access(c: Context<AppEnv>, ownerOnly = false) {
  const user = c.get('user')!.id;
  const g = await c.env.DB.prepare(
    `SELECT g.id,g.owner_id,g.locked,g.chat_version FROM friend_groups g
    JOIN friend_members m ON m.group_id=g.id WHERE m.user_id=? AND g.id=?`,
  )
    .bind(user, c.req.param('id'))
    .first<{ id: string; owner_id: number; locked: number; chat_version: number }>();
  if (!g || (g.locked && c.req.method !== 'DELETE')) throw missing();
  const owner = g.owner_id === user;
  if (ownerOnly && !owner) throw new ApiError(403, 'owner_only');
  return { id: g.id, user, owner, chatVersion: g.chat_version };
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
  const { name: title, slug } = await body(
    c,
    z.object({
      name,
      slug: z
        .string()
        .regex(/^[a-z0-9][a-z0-9-]{2,31}$/)
        .optional(),
    }),
  );
  const user = c.get('user')!.id,
    db = c.env.DB,
    id = crypto.randomUUID();
  const [created] = await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO friend_groups(id,name,owner_id,invite,slug)
      SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM friend_groups WHERE owner_id=?)<30`,
      )
      .bind(id, title, user, crypto.randomUUID(), slug ?? null, user),
    db.prepare('INSERT INTO friend_members SELECT id,owner_id FROM friend_groups WHERE id=?').bind(id),
  ]);
  if (!created?.meta.changes) throw new ApiError(slug ? 409 : 429, slug ? 'slug_taken' : 'group_limit');
  return c.json({ id }, 201);
});

groupRoutes.post('/groups/join', async (c) => {
  const { invite, slug } = await body(c, z.object({ invite: z.string().uuid(), slug: z.string().max(32).optional() }));
  const user = c.get('user')!.id,
    db = c.env.DB;
  const [, result] = await db.batch([
    db
      .prepare(
        'INSERT OR IGNORE INTO friend_members SELECT id,? FROM friend_groups WHERE invite=? AND locked=0 AND (? IS NULL OR slug=?)',
      )
      .bind(user, invite, slug ?? null, slug ?? null),
    db
      .prepare('SELECT id FROM friend_groups WHERE invite=? AND locked=0 AND (? IS NULL OR slug=?)')
      .bind(invite, slug ?? null, slug ?? null),
  ]);
  if (!result?.results[0]) throw missing();
  return c.json(result.results[0]);
});

groupRoutes.get('/groups/:id', async (c) => {
  const { id, owner } = await access(c);
  const db = c.env.DB;
  const [members, posts, profile, upcoming] = await db.batch([
    db
      .prepare(
        `SELECT u.id,COALESCE(${CHAT_AUTHOR_SQL},'№'||u.id) AS name,COALESCE(game.cuts,0) cuts,COALESCE(game.skin,0) skin,
        u.google_sub LIKE 'guest:%' guest FROM friend_members m JOIN users u ON m.user_id=u.id LEFT JOIN players game ON game.user_id=u.id WHERE group_id=? ORDER BY cuts DESC,u.id`,
      )
      .bind(id),
    db
      .prepare(
        `SELECT b.id,b.user_id AS userId,b.place_id AS placeId,b.stars,b.note,b.updated_at AS updatedAt,
      p.name,p.address,c.slug AS city FROM friend_posts b JOIN places p ON b.place_id=p.id JOIN cities c ON c.id=p.city_id
      WHERE b.group_id=? AND p.status!='hidden' AND c.active=1 ORDER BY b.updated_at DESC,b.id DESC`,
      )
      .bind(id),
    db
      .prepare(
        'SELECT CASE WHEN ? THEN invite END invite,photo FROM friend_groups LEFT JOIN room_photos ON group_id=id WHERE id=?',
      )
      .bind(Number(owner), id),
    db
      .prepare(
        `SELECT o.title,o.starts,p.name FROM outings o JOIN places p ON p.id=o.place_id WHERE o.group_id=? AND starts>=unixepoch() AND p.status!='hidden' ORDER BY starts LIMIT 1`,
      )
      .bind(id),
  ]);
  return c.json({
    members: members!.results,
    posts: posts!.results,
    ...(profile!.results[0] as { invite: string | null; photo: string | null }),
    next: upcoming!.results[0] ?? null,
  });
});

groupRoutes.get('/groups/:id/activity', async (c) => {
  const { id, user, chatVersion } = await access(c);
  const db = c.env.DB;
  const chat = db
    .prepare('SELECT id,author,message,created FROM room_messages WHERE group_id=? ORDER BY id DESC LIMIT 40')
    .bind(id);
  if (c.req.query('only') === 'chat') {
    const version = c.req.query('version');
    if (version === String(chatVersion)) return c.json({ unchanged: true, chatVersion });
    return c.json({ messages: (await chat.all()).results, ...(version == null ? {} : { chatVersion }) });
  }
  const [plans, debts, messages] = await db.batch([
    db
      .prepare(
        `SELECT o.id,o.title,o.host,o.starts,p.name,p.address,
 (SELECT group_concat(user_id) FROM attendance WHERE outing=o.id) participants
 FROM outings o JOIN places p ON p.id=o.place_id WHERE group_id=? AND starts>unixepoch()-7200 AND p.status!='hidden' ORDER BY starts LIMIT 40`,
      )
      .bind(id),
    db
      .prepare(
        `SELECT id,payer,debtor,label,cents,state FROM shares WHERE group_id=? AND (payer=? OR debtor=?) AND state IN ('pending','accepted') ORDER BY id DESC`,
      )
      .bind(id, user, user),
    chat,
  ]);
  return c.json({ chatVersion, plans: plans!.results, debts: debts!.results, messages: messages!.results });
});

const positive = z.number().int().positive();
const label = z.string().trim().min(1).max(64);
const commands = z.discriminatedUnion('action', [
  z.object({ action: z.literal('say'), message: z.string().trim().min(1).max(280) }),
  z.object({ action: z.literal('erase'), key: positive }),
  z.object({ action: z.literal('plan'), title: label, placeId: positive, starts: positive }),
  z.object({ action: z.literal('cancel'), key: positive }),
  z.object({ action: z.literal('attend'), key: positive, going: z.boolean() }),
  z.object({
    action: z.literal('split'),
    label,
    cents: positive.max(10000000),
    members: z.array(positive).min(2).max(20),
    nonce: z.string().uuid(),
  }),
  z.object({ action: z.literal('settle'), key: positive, state: z.enum(['accepted', 'declined', 'paid']) }),
]);
groupRoutes.post('/groups/:id/activity', async (c) => {
  const { id, user, owner } = await access(c),
    db = c.env.DB;
  const cmd = await body(c, commands);
  const q = (sql: string, ...args: (string | number)[]) => db.prepare(sql).bind(...args);
  const role = Number(owner);
  switch (cmd.action) {
    case 'say': {
      const saved = await q(
        `INSERT INTO room_messages(group_id,author,message) SELECT ?,?,?
 WHERE NOT EXISTS(SELECT 1 FROM room_messages WHERE author=? AND created>unixepoch()-2)`,
        id,
        user,
        cmd.message,
        user,
      ).run();
      if (!saved.meta.changes) throw new ApiError(429, 'slow_down');
      break;
    }
    case 'erase':
      if (
        !(
          await q(
            'DELETE FROM room_messages WHERE group_id=? AND id=? AND (author=? OR ?=1)',
            id,
            cmd.key,
            user,
            role,
          ).run()
        ).meta.changes
      )
        throw missing();
      break;
    case 'plan': {
      const now = Date.now() / 1000;
      if (cmd.starts <= now || cmd.starts > now + 366 * 86400) throw new ApiError(400, 'future_date');
      const result = await q(
        `INSERT INTO outings(group_id,host,place_id,starts,title)
 SELECT ?,?,p.id,?,? FROM places p JOIN cities c ON p.city_id=c.id WHERE p.id=? AND p.status='open' AND c.active=1
 AND (SELECT COUNT(*) FROM outings WHERE group_id=? AND starts>unixepoch()-7200)<40`,
        id,
        user,
        cmd.starts,
        cmd.title,
        cmd.placeId,
        id,
      ).run();
      if (!result.meta.changes) throw new ApiError(409, 'plan_unavailable');
      break;
    }
    case 'attend':
      if (
        !(await q('SELECT id FROM outings WHERE group_id=? AND id=? AND starts>unixepoch()-7200', id, cmd.key).first())
      )
        throw missing();
      await q(
        cmd.going
          ? 'INSERT OR IGNORE INTO attendance VALUES(?,?)'
          : 'DELETE FROM attendance WHERE outing=? AND user_id=?',
        cmd.key,
        user,
      ).run();
      break;
    case 'cancel':
      if (
        !(await q('DELETE FROM outings WHERE group_id=? AND id=? AND (host=? OR ?=1)', id, cmd.key, user, role).run())
          .meta.changes
      )
        throw missing();
      break;
    case 'split': {
      const n = cmd.members.length;
      if (new Set(cmd.members).size !== n || !cmd.members.includes(user) || cmd.cents < n)
        throw new ApiError(400, 'invalid_split');
      const allowed = await q(
        'SELECT count(*) n FROM friend_members WHERE group_id=? AND user_id IN (SELECT value FROM json_each(?))',
        id,
        JSON.stringify(cmd.members),
      ).first<number>('n');
      if (allowed !== n) throw missing();
      const prior = await q(
        'SELECT nonce FROM shares WHERE group_id=? AND payer=? AND nonce=? LIMIT 1',
        id,
        user,
        cmd.nonce,
      ).first();
      if (prior) break;
      if (
        await q(
          'SELECT 1 FROM shares WHERE group_id=? AND payer=? AND created>unixepoch()-10 LIMIT 1',
          id,
          user,
        ).first()
      )
        throw new ApiError(429, 'slow_down');
      // The payer covers the fractional remainder. One insert for all participants.
      await q(
        `INSERT OR IGNORE INTO shares(group_id,payer,debtor,label,cents,nonce)
 SELECT ?,?,value,?,?,? FROM json_each(?) WHERE value!=?`,
        id,
        user,
        cmd.label,
        Math.floor(cmd.cents / n),
        cmd.nonce,
        JSON.stringify(cmd.members),
        user,
      ).run();
      break;
    }
    case 'settle': {
      const participant =
        cmd.state === 'accepted' ? 'debtor=?' : cmd.state === 'paid' ? 'payer=?' : '? IN (payer,debtor)';
      const prev = cmd.state === 'paid' ? 'accepted' : 'pending';
      const result = await q(
        `UPDATE shares SET state=? WHERE group_id=? AND id=? AND state=? AND ${participant}`,
        cmd.state,
        id,
        cmd.key,
        prev,
        user,
      ).run();
      if (!result.meta.changes) throw missing();
      break;
    }
  }
  return c.json({ ok: true });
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
  const input = await body(
    c,
    z.union([
      z.object({ name }),
      z.object({ rotate: z.literal(true) }),
      z.object({
        photo: z
          .string()
          .max(7900)
          .min(100)
          .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/)
          .refine((value) => {
            try {
              return atob(value.slice(23)).endsWith('\xff\xd9');
            } catch {
              return false;
            }
          })
          .nullable(),
      }),
    ]),
  );
  if ('photo' in input) {
    if (input.photo === null) await c.env.DB.prepare('DELETE FROM room_photos WHERE group_id=?').bind(id).run();
    else
      await c.env.DB.prepare('INSERT OR REPLACE INTO room_photos(group_id,photo) VALUES(?,?)')
        .bind(id, input.photo)
        .run();
    return c.json({ ok: true });
  }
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
  const clean = [
    db
      .prepare('DELETE FROM attendance WHERE user_id=? AND outing IN (SELECT id FROM outings WHERE group_id=?)')
      .bind(target, id),
    db.prepare('DELETE FROM outings WHERE group_id=? AND host=?').bind(id, target),
    db.prepare('DELETE FROM room_messages WHERE group_id=? AND author=?').bind(id, target),
    db.prepare('DELETE FROM shares WHERE group_id=? AND (payer=? OR debtor=?)').bind(id, target, target),
    remove,
  ];
  if (owner) clean.push(db.prepare('UPDATE friend_groups SET invite=? WHERE id=?').bind(crypto.randomUUID(), id));
  await db.batch(clean);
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
