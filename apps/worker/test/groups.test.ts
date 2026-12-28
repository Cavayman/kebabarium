import { env, SELF } from 'cloudflare:test';
import { expect, it } from 'vitest';
import { cookieFrom, googleIdToken, MUTATE_HEADERS, seedDev } from './helpers';

async function req(cookie: string, path = '', method = 'GET', data?: unknown, status = 200) {
  const res = await SELF.fetch('http://kb.test/api' + path, {
    method,
    headers: { ...MUTATE_HEADERS, Cookie: cookie },
    body: JSON.stringify(data),
  });
  const raw = await res.text();
  expect(res.status, raw).toBe(status);
  return JSON.parse(raw);
}
async function login(sub: string, cookie = '') {
  const credential = await googleIdToken({ sub, email: sub + '@example.com' });
  const r = await SELF.fetch('http://kb.test/api/auth/google', {
    method: 'POST',
    headers: { ...MUTATE_HEADERS, Cookie: cookie },
    body: JSON.stringify({ credential }),
  });
  return cookieFrom(r, 'kb_session')!;
}
it('keeps visit marks private and counts one published text per place regardless of stars',async()=>{
  await seedDev();
  const cookie=await login('traveller');
  const p=await req(cookie,'/player/start','POST',{});
  const stamp='/player/stamps/1';
  await req(cookie,stamp,'PUT',{visit:true,lat:0},400);
  await req(cookie,'/player/stamps/999999','PUT',{visit:true},404);
  for(const payload of [{},{visit:true},{visit:true},{}]) await req(cookie,stamp,'PUT',payload);
  const read=()=>req(cookie,'/player');
  expect((await read()).items).toEqual([expect.objectContaining({id:1,visited:1,reviewed:0})]);
  await env.DB.prepare("INSERT INTO ratings(user_id,place_id,stars,text,is_anonymous,weight,status) VALUES(?,1,1,'cold',0,1,'published')").bind(p.id).run();
  for(const stars of [1,5]){
    await env.DB.prepare('UPDATE ratings SET stars=? WHERE user_id=?').bind(stars,p.id).run();
    expect((await read()).items).toEqual([expect.objectContaining({id:1,visited:1,reviewed:1})]);
  }
  await env.DB.prepare("UPDATE ratings SET status='held' WHERE user_id=?").bind(p.id).run();
  expect((await read()).items[0].reviewed).toBe(0);
  expect((await read()).cuts).toBe(p.cuts);
  expect((await req(await login('other-traveller'),'/player')).items).toEqual([]);
});
it('returns private launcher counters without message bodies, own messages or settlement',async()=>{
  await seedDev();
  const a=await login('widget-a'), b=await login('widget-b'), outsider=await login('widget-c');
  expect(await req('', '/player/launcher')).toBeNull();
  const game=await req(a,'/player/start','POST',{});
  const {id}=await req(a,'/groups','POST',{name:'Grill'},201);
  const url='/groups/'+id;
  const {invite}=await req(a,url);
  await req(b,'/groups/join','POST',{invite});
  const other=await req(b,'/player');
  await env.DB.prepare('UPDATE players SET auto=1,paid_at=unixepoch()-65 WHERE user_id=?').bind(game.id).run();
  await env.DB.prepare("INSERT INTO room_messages(group_id,author,message) VALUES(?,?,'private'),(?,?,'mine')").bind(id,other.id,id,game.id).run();
  const res=await SELF.fetch('http://kb.test/api/player/launcher',{headers:{Cookie:a}});
  expect(res.headers.get('Cache-Control')).toContain('no-store');
  const view:any=await res.json();
  expect(view.game.cuts).toBe(game.cuts);
  expect(view.game.serverTime-view.game.paidAt).toBeGreaterThanOrEqual(65);
  expect(view.rooms[0].ids).toHaveLength(1);
  expect(view.peers.map((p:{id:number})=>p.id)).toEqual([other.id]);
  expect(JSON.stringify(view)).not.toContain('private');
  expect(await req(outsider,'/player/launcher')).toMatchObject({rooms:[],peers:[]});
  await env.DB.prepare('UPDATE friend_groups SET locked=1 WHERE id=?').bind(id).run();
  expect(await req(a,'/player/launcher')).toMatchObject({rooms:[],peers:[]});
});

it('keeps the board private, rates once per member, supports moderation and revocation', async () => {
  await seedDev();
  const a = await login('host'),
    b = await login('friend'),
    admin = await login('admin');
  await req('', '/groups', 'GET', undefined, 401);
  const { id } = await req(a, '/groups', 'POST', { name: 'Шаурмани' }, 201);
  const url = '/groups/' + id;
  expect((await req(a, '/groups'))[0].members).toBe(1);
  const { invite } = await req(a, url);
  await req(b, url, 'GET', undefined, 404);
  await req(admin, url, 'GET', undefined, 404);
  await req(b, '/groups/join', 'POST', { invite });
  expect((await req(b, url)).invite).toBeNull();
  await req(b, url, 'PATCH', { photo: null }, 403);
  await req(a, url, 'PATCH', { photo: 'https://example.com/tracker' }, 400);
  const photo = 'data:image/jpeg;base64,' + btoa('\xff\xd8\xff' + '0'.repeat(100) + '\xff\xd9');
  await req(a, url, 'PATCH', { photo });
  expect((await req(b, url)).photo).toEqual(photo);
  expect((await req(b, '/groups'))[0]).not.toHaveProperty('photo');
  await req(a, url, 'PATCH', { photo: null });
  expect((await req(b, url)).photo).toBeNull();
  await req(b, url, 'PATCH', { rotate: true }, 403);
  const before = await env.DB.prepare('SELECT count(*) FROM ratings').first('count(*)');
  const place = { placeId: 1, note: 'Смачно', stars: 4 };
  await req(a, url + '/posts', 'PUT', place);
  await req(b, url + '/posts', 'PUT', { ...place, stars: 6 }, 400);
  await req(b, url + '/posts', 'PUT', { ...place, stars: null });
  await req(b, url + '/posts', 'PUT', { ...place, stars: 5 });
  const board = await req(a, url);
  expect(board.posts).toHaveLength(2);
  expect(await env.DB.prepare('SELECT count(*) FROM ratings').first('count(*)')).toBe(before);
  const host = (await req(a, '/groups'))[0].ownerId;
  await req(a, url + '/members/' + host, 'DELETE', undefined, 403);
  await req(b, url + '/members/' + host, 'DELETE', undefined, 403);
  await req(b, '/admin/groups', 'GET', undefined, 403);
  const meta = (await req(admin, '/admin/groups')).find((g: { id: string }) => g.id === id);
  expect(meta.members).toBe(2);
  for (const key of ['invite', 'posts', 'note']) expect(meta).not.toHaveProperty(key);
  await req(
    b,
    url + '/posts/' + board.posts.find((p: { userId: number }) => p.userId === host).id,
    'DELETE',
    undefined,
    404,
  );
  await req(b, '/admin/groups/' + id, 'PATCH', { locked: true }, 403);
  await req(admin, '/admin/groups/' + id, 'PATCH', { locked: true });
  await req(a, url, 'GET', undefined, 404);
  await req(b, url + '/posts', 'PUT', place, 404);
  await req(b, '/groups/join', 'POST', { invite }, 404);
  await req(admin, '/admin/groups/' + id, 'PATCH', { locked: false });
  const member = board.members.find((p: { id: number }) => p.id !== host);
  await req(a, url + '/members/' + member.id, 'DELETE');
  await req(b, '/groups/join', 'POST', { invite }, 404);
  expect((await req(a, url)).posts).toHaveLength(1);
  await req(b, url, 'GET', undefined, 404);
  await req(a, url, 'PATCH', { name: 'Лавашики' });
  expect((await req(a, '/groups'))[0].name).toBe('Лавашики');
  await req(b, '/groups/join', 'POST', { invite: (await req(a, url)).invite });
  await req(b, url + '/posts', 'PUT', place);
  const other = await req(b, '/groups', 'POST', { name: 'Інша група' }, 201);
  expect((await req(b, '/groups/' + other.id)).posts).toEqual([]);
  const friendPost = (await req(a, url)).posts.find((p: { userId: number }) => p.userId === member.id);
  await req(b, '/groups/' + other.id + '/posts/' + friendPost.id, 'DELETE', undefined, 404);
  await req(a, url + '/posts/' + friendPost.id, 'DELETE');
  await req(b, url + '/posts', 'PUT', place);
  await req(b, url + '/members/' + member.id, 'DELETE');
  expect((await req(a, url)).posts).toHaveLength(1);
  await req(b, url, 'GET', undefined, 404);
});

it('limits guest privileges, links progress, keeps splits private and checks room commands', async () => {
  await seedDev();
  async function guest(name: string) {
    const r = await SELF.fetch('http://kb.test/api/player/guest', {
      method: 'POST',
      headers: MUTATE_HEADERS,
      body: JSON.stringify({ name }),
    });
    expect(r.status).toBe(201);
    return cookieFrom(r, 'kb_session')!;
  }
  const a = await guest('Appa'),
    b = await guest('Nyam'),
    d = await guest('Sushi');
  const host = await req(a, '/player'),
    friend = await req(b, '/player');
  await req(a, '/me/ratings', 'GET', undefined, 401);
  await req(a, '/admin/groups', 'GET', undefined, 401);
  await req(a, '/player/start', 'POST', {});
  await req(a, '/player', 'PUT', { revision: 0, delta: 480, skin: 0 }, 409);
  await req(a, '/player', 'PUT', { revision: 0, delta: 1, skin: 3 }, 409);
  await req(a, '/player', 'PUT', { revision: 0, delta: 4, skin: 1 });
  await req(a, '/player', 'PUT', { revision: 0, delta: 4, skin: 1 }, 409);
  await req(a, '/player/stamps/1', 'PUT', {visit:true});
  const { id } = await req(a, '/groups', 'POST', { name: 'Appa club', slug: 'appa-club' }, 201);
  const url = '/groups/' + id,
    path = url + '/activity',
    { invite } = await req(a, url);
  await req(b, '/groups/join', 'POST', { invite, slug: 'other' }, 404);
  await req(b, '/groups/join', 'POST', { invite, slug: 'appa-club' });
  await req(d, path, 'GET', undefined, 404);
  const act = (cookie: string, cmd: object, status = 200) => req(cookie, path, 'POST', cmd, status);
  await act(a, { action: 'plan', placeId: 1, starts: Math.floor(Date.now() / 1000) + 86400, title: 'Dinner' });
  const key = (await req(b, path)).plans[0].id;
  expect((await req(b, url)).next.title).toEqual('Dinner');
  await act(b, { action: 'attend', key, going: true });
  await act(b, { action: 'cancel', key }, 404);
  await act(a, { action: 'say', message: 'hi' });
  const bill = {
    action: 'split',
    label: 'Dinner',
    cents: 10001,
    members: [host.id, friend.id],
    nonce: crypto.randomUUID(),
  };
  await act(a, bill);
  await act(a, bill);
  await act(a, { ...bill, nonce: crypto.randomUUID() }, 429);
  expect(Object.keys(await req(b, path + '?only=chat'))).toEqual(['messages']);
  const { debts, plans, messages } = await req(b, path);
  expect(debts).toHaveLength(1);
  expect(debts[0].cents).toBe(5000);
  expect(plans[0].participants).toBe(String(friend.id));
  expect(messages[0].message).toBe('hi');
  await req(d, '/groups/join', 'POST', { invite });
  expect((await req(d, path)).debts).toEqual([]);
  const accept = { action: 'settle', state: 'accepted', key: debts[0].id };
  await act(a, accept, 404);
  await act(b, accept);
  await act(b, { ...accept, state: 'paid' }, 404);
  const credential = await googleIdToken({ sub: 'upgrade' });
  const login = await SELF.fetch('http://kb.test/api/auth/google', {
    method: 'POST',
    headers: { ...MUTATE_HEADERS, Cookie: a },
    body: JSON.stringify({ credential }),
  });
  const linked = cookieFrom(login, 'kb_session')!;
  expect((await req(linked, '/player')).cuts).toBe(4);
  expect((await req(linked, '/player')).items).toEqual([expect.objectContaining({id:1,visited:1})]);
  expect((await req(linked, url)).invite).toBe(invite);
  await req(a, url, 'GET', undefined, 401);
  await act(linked, { ...accept, state: 'paid' });
  expect((await req(b, path)).debts).toHaveLength(0);
});
it.each([false, true])(
  'retains invited guest data through Google and another login (existing=%s)',
  async (existing) => {
    await seedDev();
    const owner = await login('owner-' + existing);
    const { id } = await req(owner, '/groups', 'POST', { name: 'Crew', slug: 'friend-crew-' + existing }, 201);
    const url = '/groups/' + id;
    const { invite } = await req(owner, url);
    if (existing) {
      const account = await login('returning-' + existing);
      await req(account, '/player', 'PUT', { revision: 0, delta: 5, skin: 1 });
      await req(account, '/groups/join', 'POST', { invite });
    }
    const guest = cookieFrom(
      await SELF.fetch('http://kb.test/api/player/guest', {
        method: 'POST',
        headers: MUTATE_HEADERS,
        body: JSON.stringify({ name: 'WrapQA' }),
      }),
      'kb_session',
    )!;
    await req(guest, '/groups/join', 'POST', { invite, slug: 'friend-crew-' + existing });
    await req(guest, '/player', 'PUT', { revision: 0, delta: 14, skin: 2 });
    await req(guest, '/player/upgrade', 'POST', { revision: 1, kind: 'power' }, 409);
    const bought = await req(guest, '/player/upgrade', 'POST', { revision: 1, kind: 'auto' });
    await req(guest, '/player/upgrade', 'POST', { revision: 1, kind: 'auto' }, 409);
    await req(guest, '/player/stamps/1', 'PUT', {});
    await req(guest, url + '/posts', 'PUT', { placeId: 1, note: 'yum', stars: 5 });
    await req(guest, url + '/activity', 'POST', { action: 'say', message: 'hello' });
    const linked = await login('returning-' + existing, guest);
    await req(guest, url, 'GET', undefined, 401);
    await req(linked, '/auth/logout', 'POST', {});
    const again = await login('returning-' + existing);
    const p = await req(again, '/player');
    expect(p).toMatchObject({
      cuts: (existing ? 19 : 14) + p.paidAt - bought.paidAt,
      auto: 1,
      power: 0,
      skin: 2,
      guest: 0,
    });
    expect(p.items[0].id).toBe(1);
    expect(await req(again, '/groups')).toMatchObject([{ id, members: 2 }]);
    const board = await req(again, url);
    expect(board.invite).toBeNull();
    expect(board.posts[0]).toMatchObject({ userId: p.id, stars: 5 });
    expect((await req(again, url + '/activity')).messages[0].author).toBe(p.id);
  },
);
it('settles closed grills once, clips expired shifts, limits idle time and caches anonymous scores', async () => {
  await seedDev();
  const cookie = await login('idle');
  const id = (await req(cookie, '/player')).id;
  await req(cookie, '/player/start', 'POST', {});
  await env.DB.prepare(
    'UPDATE players SET cuts=1000,auto=1,paid_at=unixepoch()-90000,rookie=unixepoch()-89400 WHERE user_id=?',
  )
    .bind(id)
    .run();
  const claim = () => req(cookie, '/player/start', 'POST', {});
  const pair = await Promise.all([claim(), claim()]);
  expect(pair[0].earned + pair[1].earned).toBeGreaterThanOrEqual(87000);
  expect(pair[0].earned + pair[1].earned).toBeLessThan(87005);
  const hire = await req(cookie, '/player/upgrade', 'POST', { revision: 0, kind: 'rookie' });
  expect(hire.wages).toBe(60);
  await req(cookie, '/player/upgrade', 'POST', { revision: 0, kind: 'rookie' }, 409);
  await env.DB.prepare('UPDATE players SET paid_at=unixepoch()-600,rookie=unixepoch()-300 WHERE user_id=?')
    .bind(id)
    .run();
  const p = await claim();
  expect(p.earned).toBeGreaterThanOrEqual(900);
  expect(p.earned).toBeLessThan(905);
  const top = await req(cookie, '/grill/top');
  expect(top.results.length).toBeGreaterThan(0);
  expect(Object.keys(top.results[0]).sort()).toEqual(['cuts', 'nick', 'skin', 'tag']);
  expect((await req('', '/grill/top')).at).toBe(top.at);
});
it('shares one passive clock between desktop taps and a returning phone', async () => {
  await seedDev();
  const cookie = await login('devices');
  const phone = () => req(cookie, '/player/start', 'POST', {});
  const { id, revision } = await phone();
  await env.DB.prepare('UPDATE players SET auto=1,paid_at=unixepoch()-3600 WHERE user_id=?')
    .bind(id).run();
  const desktop = (rev: number) =>
    req(cookie, '/player', 'PUT', { revision: rev, taps: [1], delta: 0, skin: 0 });
  const first = await desktop(revision);
  expect(first.cuts).toBeGreaterThanOrEqual(3601);
  const resumed = await phone();
  expect(resumed.revision).toBe(first.revision);
  expect(resumed.cuts - first.cuts).toBe(resumed.paidAt - first.paidAt);
  const next = await desktop(first.revision);
  expect(next.cuts - first.cuts).toBe(1 + next.paidAt - first.paidAt);
});

it('deduplicates room friends, scopes guest nicks and respects public privacy settings', async () => {
  await seedDev();
  const owner = await login('raceowner'),
    stranger = await login('stranger');
  const guest = cookieFrom(
    await SELF.fetch('http://kb.test/api/player/guest', {
      method: 'POST',
      headers: MUTATE_HEADERS,
      body: JSON.stringify({ name: 'PrivateBuddy' }),
    }),
    'kb_session',
  )!;
  await req(guest, '/player', 'PUT', { revision: 0, delta: 9, skin: 2 });
  await env.DB.prepare("UPDATE players SET badge='Хитрюля' WHERE user_id=(SELECT id FROM users WHERE nickname='PrivateBuddy')").run();
  expect((await req(guest, '/player')).badge).toBe('Хитрюля');
  for (const name of ['Race A', 'Race B']) {
    const { id } = await req(owner, '/groups', 'POST', { name }, 201);
    await req(guest, '/groups/join', 'POST', { invite: (await req(owner, '/groups/' + id)).invite });
  }
  await req('', '/player/friends', 'GET', undefined, 401);
  expect((await req(owner, '/player/friends')).results).toMatchObject([{ nick: 'PrivateBuddy', badge:'Хитрюля', skin: 2, cuts: 9 }]);
  expect((await req(stranger, '/player/friends')).results).toEqual([]);
  await req(owner, '/me', 'PATCH', { nickname: 'PublicGrill', hideFromLeaderboard: false });
  await req(stranger, '/me', 'PATCH', { nickname: 'HiddenGrill', hideFromLeaderboard: true });
  for (const who of [owner, stranger]) await req(who, '/player', 'PUT', { revision: 0, delta: 12, skin: 1 });
  await caches.default.delete(new Request('http://kb.test/api/grill/top?v=2'));
  const top = await req('', '/grill/top');
  expect(top.results).toContainEqual({
    nick: 'PublicGrill',
    cuts: 12,
    skin: 1,
    tag: (await req(owner, '/player')).tag,
  });
  expect(top.results).toContainEqual({ nick: null, cuts: 9, skin: 2, tag: (await req(guest, '/player')).tag });
  expect(JSON.stringify(top)).not.toMatch(/PrivateBuddy|HiddenGrill|Хитрюля/);
});

it('spends a shop gift once without affecting cuts or the ranking', async () => {
  await seedDev();
  const cookie = await login('gift');
  const { id } = await req(cookie, '/player/start', 'POST', {});
  await env.DB.prepare('UPDATE players SET shop_credit=60 WHERE user_id=?').bind(id).run();
  const hire = await req(cookie, '/player/upgrade', 'POST', { revision: 0, kind: 'rookie' });
  expect(hire).toMatchObject({ cuts: 0, shopCredit: 60, wages: 60 });
  await req(cookie, '/player/upgrade', 'POST', { revision: 1, kind: 'power' }, 409);
});

it('prices kitchen upgrades and settles four independent shifts before reusing a seat', async () => {
  await seedDev();
  const cookie = await login('kitchen');
  const { id } = await req(cookie, '/player/start', 'POST', {});
  await env.DB.prepare('UPDATE players SET shop_credit=7740 WHERE user_id=?').bind(id).run();
  const buy = (revision:number,kind:string,status=200) => req(cookie,'/player/upgrade','POST',{revision,kind},status);
  await buy(0,'line');
  await buy(1,'neon');
  await buy(2,'sauce');
  for(let i=0;i<4;i++) await buy(3+i,'rookie');
  await buy(7,'regular',409);
  await env.DB.prepare('UPDATE players SET shop_credit=10000 WHERE user_id=?').bind(id).run();
  await buy(7,'rookie',409);
  await env.DB.prepare('UPDATE players SET paid_at=unixepoch()-10,rookie2=unixepoch()-3 WHERE user_id=?').bind(id).run();
  const paid = await req(cookie,'/player/start','POST',{});
  expect(paid.earned).toBeGreaterThanOrEqual(124);
  expect(paid.earned).toBeLessThan(150);
  expect(paid.wages).toBe(240);
  const hired=await buy(7,'rookie');
  expect(hired.rookie2).toBeGreaterThan(paid.rookie2);
  expect(hired.rookie).toBe(paid.rookie);
  expect(hired.wages).toBe(300);
});

it('prices combo batches from owned gear and enforces continuation and tap limits', async () => {
  await seedDev();
  const cookie=await login('hotgrill');
  const {id}=await req(cookie,'/player/start','POST',{});
  await env.DB.prepare('UPDATE players SET power=5,line=5,neon=5,sauce=5,credit=144,paid_at=unixepoch()+100,tick=unixepoch()+100 WHERE user_id=?').bind(id).run();
  const send=(revision:number,taps:number[],status=200)=>req(cookie,'/player','PUT',{revision,taps,delta:0,skin:0},status);
  const run=Array.from({length:24},(_,i)=>i+1);
  await send(0,[1,24],400);
  const first=await send(0,run.slice(0,7));
  expect(first.cuts).toBe(460);
  expect((await send(1,[24],409)).error.reason).toBe('combo');
  expect((await send(0,[1],409)).error.reason).toBe('revision');
  // The first save restarted passive income; hold it so a clock tick between the saves adds nothing.
  await env.DB.prepare('UPDATE players SET paid_at=unixepoch()+100 WHERE user_id=?').bind(id).run();
  const end=await send(1,run.slice(7));
  expect(end.cuts).toBe((4+14+36+4+2+3+4)*46);
  // Avoid crossing a real-time one-second refill boundary on slow runners.
  await env.DB.prepare('UPDATE players SET credit=0,tick=unixepoch()+100 WHERE user_id=?').bind(id).run();
  expect((await send(2,[25],409)).error).toMatchObject({reason:'rate',retryAfter:1});
});

it('continues a long run across a save and doubles the 320th slice at x25', async () => {
  await seedDev();
  const cookie = await login('grillmaster');
  const { id } = await req(cookie, '/player/start', 'POST', {});
  await env.DB.prepare('UPDATE players SET credit=480 WHERE user_id=?').bind(id).run();
  const send = (revision: number, taps: number[]) =>
    req(cookie, '/player', 'PUT', { revision, taps, delta: 0, skin: 0 });
  const first = await send(0, Array.from({length: 240}, (_, i) => i + 1));
  const second = await send(first.revision, Array.from({length: 79}, (_, i) => i + 241));
  const last = await send(second.revision, [320, 321]);
  expect(last.cuts - second.cuts).toBe(75);
});

it('charges arcade gear once and settles upgraded taps and offline grills', async () => {
  await seedDev();
  const cookie = await login('arcade');
  const start = () => req(cookie, '/player/start', 'POST', {});
  const { id } = await start();
  const buy = (revision: number, kind: string, status = 200) =>
    req(cookie, '/player/upgrade', 'POST', {revision, kind}, status);
  await buy(0, 'lava', 409);
  await env.DB.prepare('UPDATE players SET shop_credit=1180010 WHERE user_id=?').bind(id).run();
  await buy(0, 'auto');
  await buy(1, 'solar');
  await buy(1, 'solar', 409);
  await buy(2, 'kitsune');
  const p = await buy(3, 'lava');
  expect(p).toMatchObject({ lava:1, solar:1, kitsune:1, auto:1 });
  await buy(4, 'kitsune', 409);
  await env.DB.prepare('UPDATE players SET paid_at=unixepoch()-10 WHERE user_id=?').bind(id).run();
  const paid = await start();
  expect(paid.cuts - p.cuts).toBeGreaterThanOrEqual(80);
  expect((paid.cuts - p.cuts) % 8).toBe(0);
  const hit = await req(cookie, '/player', 'PUT', { revision:paid.revision, taps:[1], delta:0, skin:0 });
  expect((hit.cuts - paid.cuts) % 8).toBe(3);
});
