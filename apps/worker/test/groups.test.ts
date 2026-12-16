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
async function login(sub: string) {
  const credential = await googleIdToken({ sub, email: sub + '@example.com' });
  const r = await SELF.fetch('http://kb.test/api/auth/google', {
    method: 'POST',
    headers: MUTATE_HEADERS,
    body: JSON.stringify({ credential }),
  });
  return cookieFrom(r, 'kb_session')!;
}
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
  await req(a, '/player/stamps/1', 'PUT', {});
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
  expect((await req(linked, '/player')).items).toHaveLength(1);
  expect((await req(linked, url)).invite).toBe(invite);
  await req(a, url, 'GET', undefined, 401);
  await act(linked, { ...accept, state: 'paid' });
  expect((await req(b, path)).debts).toHaveLength(0);
});
