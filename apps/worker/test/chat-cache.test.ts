import { SELF } from 'cloudflare:test';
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
it('checks membership and refreshes chat after sends and deletions', async () => {
  await seedDev();
  const a = await login('host');
  const { id } = await req(a, '/groups', 'POST', { name: 'Kitchen' }, 201);
  const path = '/groups/' + id + '/activity';
  const poll = path + '?only=chat&version=';
  expect((await req(a, path)).chatVersion).toBe(0);
  await req(await login('outsider'), poll + 0, 'GET', undefined, 404);
  await req(a, path, 'POST', {action:'say', message:'hi'});
  const { messages, chatVersion } = await req(a, poll + 0);
  expect(messages[0].message).toBe('hi');
  expect(await req(a, poll + chatVersion)).toEqual({ unchanged:true, chatVersion });
  await req(a, path, 'POST', { action:'erase', key:messages[0].id });
  expect((await req(a, poll + chatVersion)).messages).toEqual([]);
});
