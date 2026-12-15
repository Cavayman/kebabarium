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
  await req(admin, '/admin/groups/' + id, 'PATCH', { locked: false });
  const member = board.members.find((p: { id: number }) => p.id !== host);
  await req(a, url + '/members/' + member.id, 'DELETE');
  await req(b, '/groups/join', 'POST', { invite }, 404);
  expect((await req(a, url)).posts).toHaveLength(1);
});
