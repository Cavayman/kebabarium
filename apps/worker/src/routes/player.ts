import { Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { body } from '../validate';
import { ApiError } from '../errors';
import { identity, hashIp } from '../abuse/identity';
import { isBanned } from '../abuse/rules';
import { issueSession } from '../auth/session';
import { grillCosts, upgrades, grillSpent, shifts, workers, idleCap, shiftSlots, type GrillUpgrade, sliceUnits, batchTaps } from '@kebabarium/shared';

export const playerRoutes = new Hono<AppEnv>();
export const requirePlayer: MiddlewareHandler<AppEnv> = async (c, next) => {
  const guest = c.get('guest');
  if (guest) c.set('user', { id: guest, role: 'user' });
  if (!c.get('user')) throw new ApiError(401, 'player_required');
  c.header('Cache-Control', 'private, no-store');
  await next();
};

// Charge only the overlap between each shift and the unpaid window.
const until = 'min(unixepoch(),paid_at+' + idleCap + ')';
const slots = workers.flatMap(k => [...shiftSlots(k)]);
const income =
  `(((auto+2*line)*(1+solar)+3*neon+6*lava)*max(0,${until}-paid_at)+` +
  workers.map(k => `(${shifts[k].rate}+sauce)*(${shiftSlots(k).map(slot => `max(0,min(${slot},${until})-paid_at)`).join('+')})`).join('+') +
  ')';
function settle(db: D1Database, id: number) {
  return db
    .prepare(
      `UPDATE players SET cuts=cuts+${income},paid_at=unixepoch()
 WHERE user_id=? AND paid_at<unixepoch() AND (auto+line+neon+lava>0 OR ${slots.map(slot=>slot+'>paid_at').join(' OR ')})`,
    )
    .bind(id);
}

export async function grillTag(secret: string | undefined, id: number) {
  if (!secret) throw new ApiError(503, 'not_configured');
  return (await hashIp(secret, 'grill-rank:' + id)).slice(0, 24);
}

async function profile(db: D1Database, id: number, secret: string | undefined, compact=false) {
  const [row, items] = await db.batch([
    db
      .prepare(
        `SELECT u.id,p.badge,coalesce(p.shop_credit,0) shopCredit,coalesce(u.nickname,u.first_name,'★') AS name,
      u.google_sub LIKE 'guest:%' AS guest,coalesce(p.cuts,0) cuts,coalesce(p.skin,0) skin,
      coalesce(p.auto,0) auto,coalesce(p.power,0) power,
      coalesce(p.paid_at,0) paidAt,unixepoch() serverTime,coalesce(p.wages,0) wages,
      ${[...slots,'line','neon','sauce','lava','kitsune','solar'].map(col=>`coalesce(p.${col},0) ${col}`).join(',')},
      coalesce(p.revision,0) revision FROM users u LEFT JOIN players p ON u.id=p.user_id WHERE u.id=?`,
      )
      .bind(id),
    ...(compact ? [] : [db
      .prepare(
        `WITH entries AS (
          SELECT place_id,rowid AS stamp,0 AS reviewed FROM passport WHERE user_id=?1
          UNION ALL
          SELECT place_id,0,1 FROM ratings INDEXED BY ratings_passport
          WHERE user_id=?1 AND status='published' AND length(trim(text))>0
        ), book AS (
          SELECT place_id,max(stamp) AS stamp,max(reviewed) AS reviewed FROM entries GROUP BY place_id
        )
        SELECT p.id,p.name,c.slug city,b.reviewed,v.place_id IS NOT NULL AS visited
        FROM book b JOIN places p ON p.id=b.place_id JOIN cities c ON c.id=p.city_id
        LEFT JOIN passport_visits v ON v.user_id=?1 AND v.place_id=b.place_id
        WHERE p.status!='hidden' AND c.active=1 ORDER BY b.stamp DESC,p.id DESC`,
      )
      .bind(id)]),
  ]);
  return { tag: await grillTag(secret, id), ...(row!.results[0] as Record<string, unknown>), items: items?.results };
}
playerRoutes.use('/player/*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  await next();
});
playerRoutes.get('/player', async (c) => {
  const id = c.get('user')?.id ?? c.get('guest');
  return c.json(id ? await profile(c.env.DB, id, c.env.IP_HASH_SECRET) : null);
});
function friends(db:D1Database, me:number) {
  return db.prepare(
    `
    WITH peers AS (
      SELECT DISTINCT other.user_id AS id FROM friend_members mine
      JOIN friend_groups g ON g.id=mine.group_id AND g.locked=0
      JOIN friend_members other ON other.group_id=mine.group_id
      WHERE mine.user_id=? AND other.user_id<>?
    )
    SELECT peers.id, u.nickname nick, p.badge, coalesce(p.cuts,0) cuts,coalesce(p.skin,0) skin
    FROM peers JOIN users u ON u.id=peers.id LEFT JOIN players p ON p.user_id=peers.id
    ORDER BY cuts DESC,peers.id`,
  )
    .bind(me, me);
}
// This response must never enter the public leaderboard cache.
playerRoutes.get('/player/friends', requirePlayer, async (c) => {
  const { results } = await friends(c.env.DB,c.get('user')!.id).all();
  return c.json({ results, at: Date.now() });
});
// Read-only snapshot. Never settle the grill, fetch message bodies or load passport rows here.
playerRoutes.get('/player/launcher', async c=>{
  const id=c.get('user')?.id ?? c.get('guest');
  if(!id) return c.json(null);
  const db=c.env.DB;
  const [game,rooms,peers]=await db.batch<Record<string,unknown>>([
    db.prepare(`SELECT cuts,paid_at paidAt,unixepoch() serverTime,auto,line,solar,neon,lava,sauce,${slots.join(',')}
      FROM players WHERE user_id=?`).bind(id),
    // Match the last 40 messages visible in each chat. Exclude own messages after the index seek.
    db.prepare(`SELECT m.group_id AS room,
       (SELECT json_group_array(id) FROM
         (SELECT id,author FROM room_messages WHERE group_id=m.group_id ORDER BY id DESC LIMIT 40)
         WHERE author<>?) AS ids
       FROM friend_members m JOIN friend_groups g ON g.id=m.group_id
       WHERE m.user_id=? AND g.locked=0`).bind(id,id),
    friends(db,id)
  ]);
  return c.json({
    id,game:game!.results[0]??null,
    rooms:rooms!.results.map(r=>({room:r.room,ids:JSON.parse(String(r.ids))})),
    peers:peers!.results.map(({id,nick,cuts,skin})=>({id,nick,cuts,skin}))
  });
});
playerRoutes.post('/player/guest', async (c) => {
  const { name } = await body(
    c,
    z.object({
      name: z
        .string()
        .trim()
        .regex(/^[\p{L}\p{N}_.-]{2,24}$/u),
    }),
  );
  if (c.get('user') || c.get('guest')) throw new ApiError(409, 'session_exists');
  const db = c.env.DB,
    who = await identity(c);
  if (await isBanned(db, who)) throw new ApiError(403, 'banned');
  const quota = await db
    .prepare(
      `INSERT INTO guest_limits VALUES(?,date('now'),1)
 ON CONFLICT(ip) DO UPDATE SET day=excluded.day,n=CASE WHEN day=excluded.day THEN n+1 ELSE 1 END
 WHERE day!=excluded.day OR n<25 RETURNING n`,
    )
    .bind(who.ipHash)
    .first();
  if (!quota) throw new ApiError(429, 'guest_limit');
  const uid = crypto.randomUUID();
  const guest = await db
    .prepare("INSERT INTO users(google_sub,email,nickname,hide_from_leaderboard) VALUES(?,'',?,1) RETURNING id")
    .bind('guest:' + uid, name)
    .first<number>('id');
  await issueSession(c, guest!);
  return c.json(await profile(db, guest!, c.env.IP_HASH_SECRET), 201);
});
playerRoutes.post('/player/start', requirePlayer, async (c) => {
  const db = c.env.DB,
    id = c.get('user')!.id;
  const [, before] = await db.batch([
    db.prepare('INSERT OR IGNORE INTO players(user_id,paid_at) VALUES(?,unixepoch())').bind(id),
    db.prepare(`SELECT ${income} earned FROM players WHERE user_id=?`).bind(id),
    settle(db, id),
  ]);
  return c.json({ ...(await profile(db, id, c.env.IP_HASH_SECRET)), ...(before!.results[0] as { earned: number }) });
});
playerRoutes.put('/player', requirePlayer, async (c) => {
  const id = c.get('user')!.id,
    db = c.env.DB;
  const { revision, delta, skin, taps } = await body(
    c,
    z.object({
      revision: z.number().int().nonnegative(),
      delta: z.number().int().min(0).max(3180),
      taps: z.array(z.number().int().min(1).max(2147483647)).max(batchTaps).default([]),
      skin: z.number().int().min(0).max(5),
    }),
  );
  // A batch can continue a combo across a save, or restart at one after a pause.
  if (taps.some((n,i) => n !== 1 && (i ? n !== taps[i-1]! + 1 : revision === 0))) {
    throw new ApiError(400, 'validation_error');
  }
  const units = taps.reduce((total,n) => total + sliceUnits(n),0);
  // delta is reserved for legacy clients/drafts. Price new taps using the stored
  // equipment, charging the existing eight-taps/s budget per input, not per point.
  const gain = '(?1 + ?2*(1+power*power+2*line+neon+sauce+2*kitsune))';
  const debit = '(?1 + ?3*(1+power))';
  const budget = 'min(60*(8*(1+power)),credit+max(0,unixepoch()-tick)*(8*(1+power)))';
  const [_, saved] = await db.batch([
    db.prepare('INSERT OR IGNORE INTO players(user_id,paid_at) VALUES(?,unixepoch())').bind(id),
    db
      .prepare(
        `UPDATE players SET cuts=cuts+${gain}+${income},paid_at=unixepoch(),skin=?4,revision=revision+1,
 credit=${budget}-${debit},tick=unixepoch(),combo_run=coalesce(?8,combo_run)
 WHERE user_id=?5 AND revision=?6 AND ${budget}>=${debit}
 AND cuts+${gain}+${income}>=?7 AND (?9=1 OR ?9=combo_run+1)`,
      )
      .bind(delta, units, taps.length, skin, id, revision, [0, 0, 0, 40, 120, 300][skin]!, taps.at(-1) ?? null, taps[0] ?? 1),
  ]);
  if (!saved?.meta.changes) {
    // Diagnose only rejected writes. Never loosen the atomic revision or tap checks.
    const state = await db.prepare(
      `SELECT revision, combo_run, power, ${budget} AS available FROM players WHERE user_id=?`,
    ).bind(id).first<{revision:number; combo_run:number; power:number; available:number}>();
    if (!state || state.revision !== revision)
      throw new ApiError(409, 'sync_conflict', 'sync_conflict', { reason: 'revision' });
    if (taps.length && taps[0] !== 1 && taps[0] !== state.combo_run + 1)
      throw new ApiError(409, 'sync_conflict', 'sync_conflict', { reason: 'combo' });
    const cost = delta + taps.length * (1 + state.power);
    const refill = 8 * (1 + state.power);
    if (cost > state.available) {
      throw new ApiError(409, 'sync_conflict', 'sync_conflict', {
        reason: 'rate', retryAfter: Math.ceil((cost - state.available) / refill),
      });
    }
    throw new ApiError(409, 'sync_conflict', 'sync_conflict', { reason: 'skin' });
  }
  return c.json(await profile(db, id, c.env.IP_HASH_SECRET,c.req.header('X-KB-Compact')==='1'));
});
playerRoutes.post('/player/upgrade', requirePlayer, async (c) => {
  const { revision, kind } = await body(
    c,
    z.object({ revision: z.number().int().nonnegative(), kind: z.enum([...upgrades, 'rookie', 'regular', 'ace']) }),
  );
  const id = c.get('user')!.id,
    db = c.env.DB;
  const p = await db
    .prepare('SELECT auto,power,line,neon,sauce,lava,kitsune,solar FROM players WHERE user_id=? AND revision=?')
    .bind(id, revision)
    .first<Record<GrillUpgrade, number>>();
  if (!p) throw new ApiError(409, 'sync_conflict');
  let price: number | undefined, change: string, available = '';
  if (kind === 'rookie' || kind === 'regular' || kind === 'ace') {
    const hire = shifts[kind];
    price = hire.price;
    const seats = shiftSlots(kind);
    // All RHS expressions see the old row. Only the first expired seat can start.
    change = seats.map((seat,i) => {
      const firstFree = [...seats.slice(0,i).map(s=>s+'>unixepoch()'),seat+'<=unixepoch()'].join(' AND ');
      return `${seat}=CASE WHEN ${firstFree} THEN unixepoch()+${hire.seconds} ELSE ${seat} END`;
    }).join(',') + ',wages=wages+' + price;
    available = ' AND min(' + seats.join(',') + ')<=unixepoch()';
  } else {
    price = grillCosts[kind][p[kind]];
    change = `${kind}=${kind}+1`;
  }
  if (price === undefined) throw new ApiError(409, 'max_level');
  const result = await db
    .prepare(
      `UPDATE players SET ${change},revision=revision+1,cuts=cuts+${income},paid_at=unixepoch()
    WHERE user_id=? AND revision=? AND cuts+${income}+shop_credit-wages>=? ${available}`,
    )
    .bind(id, revision, grillSpent(p) + price)
    .run();
  if (!result.meta.changes) throw new ApiError(409, 'upgrade_unavailable');
  return c.json(await profile(db, id, c.env.IP_HASH_SECRET));
});
playerRoutes.put('/player/stamps/:place', requirePlayer, async (c) => {
  const db = c.env.DB,
    id = c.get('user')!.id;
  const {visit}=await body(c,z.object({visit:z.boolean().optional()}).strict());
  const place=Number(c.req.param('place'));
  if(!Number.isSafeInteger(place)||place<=0) throw new ApiError(400,'validation_error');
  const eligible="SELECT ?,p.id FROM places p JOIN cities c ON c.id=p.city_id WHERE p.id=? AND p.status='open' AND c.active=1";
  const statements=[db.prepare('INSERT OR IGNORE INTO passport '+eligible).bind(id,place)];
  if(visit) statements.push(db.prepare('INSERT OR IGNORE INTO passport_visits '+eligible).bind(id,place));
  const result=await db.batch([...statements,db.prepare(eligible).bind(id,place)]);
  if(!result.at(-1)?.results.length) throw new ApiError(404,'missing');
  return c.json(await profile(db, id, c.env.IP_HASH_SECRET));
});

// D1 batch is atomic. Existing account votes take priority. Never reuse a guest
// row ID: old signed cookies must not acquire access to a linked Google identity.
export async function linkPlayer(db: D1Database, old: number, id: number) {
  const sql = (q: string, ...args: number[]) => db.prepare(q).bind(...args);
  await db.batch([
    settle(db, old),
    settle(db, id),
    sql(`INSERT OR IGNORE INTO friend_members SELECT group_id,? FROM friend_members WHERE user_id=?`, id, old),
    sql('UPDATE friend_groups SET owner_id=? WHERE owner_id=?', id, old),
    sql('UPDATE OR IGNORE friend_posts SET user_id=? WHERE user_id=?', id, old),
    sql('DELETE FROM friend_members WHERE user_id=?', old),
    sql('UPDATE outings SET host=? WHERE host=?', id, old),
    sql('UPDATE OR IGNORE attendance SET user_id=? WHERE user_id=?', id, old),
    sql('DELETE FROM attendance WHERE user_id=?', old),
    sql('UPDATE room_messages SET author=? WHERE author=?', id, old),
    sql('UPDATE shares SET debtor=? WHERE debtor=?', id, old),
    sql('UPDATE shares SET payer=? WHERE payer=?', id, old),
    sql("UPDATE shares SET state='declined' WHERE debtor=payer AND debtor=? AND state IN ('pending','accepted')", id),
    sql('INSERT OR IGNORE INTO passport SELECT ?,place_id FROM passport WHERE user_id=?', id, old),
    sql('INSERT OR IGNORE INTO passport_visits SELECT ?,place_id FROM passport_visits WHERE user_id=?', id, old),
    sql('DELETE FROM passport WHERE user_id=?', old),
    sql(
      `INSERT INTO players(user_id,cuts,skin,auto,power,paid_at,wages,${slots.join(',')},line,neon,sauce,lava,kitsune,solar,shop_credit,badge) SELECT ?,cuts,skin,auto,power,unixepoch(),wages,${slots.join(',')},line,neon,sauce,lava,kitsune,solar,shop_credit,badge FROM players WHERE user_id=?
 ON CONFLICT(user_id) DO UPDATE SET cuts=players.cuts+excluded.cuts,revision=players.revision+1,
 shop_credit=players.shop_credit+excluded.shop_credit,badge=coalesce(players.badge,excluded.badge),
 paid_at=unixepoch(),wages=players.wages+excluded.wages,
 ${slots.map(k=>`${k}=max(unixepoch(),players.${k})+max(0,excluded.${k}-unixepoch())`).join(',')},
 line=max(players.line,excluded.line),neon=max(players.neon,excluded.neon),sauce=max(players.sauce,excluded.sauce),
 lava=max(players.lava,excluded.lava),kitsune=max(players.kitsune,excluded.kitsune),solar=max(players.solar,excluded.solar),
 auto=max(players.auto,excluded.auto),power=max(players.power,excluded.power),
 skin=CASE WHEN excluded.skin!=0 THEN excluded.skin ELSE players.skin END`,
      id,
      old,
    ),
    sql('DELETE FROM players WHERE user_id=?', old),
    sql("UPDATE users SET nickname=NULL,google_sub='retired:'||id WHERE id=?", old),
  ]);
}
