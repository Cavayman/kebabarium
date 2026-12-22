// Run from the release checkout immediately after deployment. Read-only, no cookies.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const output = new URL('../apps/web/dist/web/', import.meta.url);
const read = (name) => readFileSync(new URL(name, output), 'utf8');
const files = JSON.parse(read('current-assets.json'));
const main = files.find((name) => name.startsWith('main-'));
const admin = files.find((name) => name.startsWith('chunk-') && read('browser/' + name).includes('data-branches'));
assert(main && admin, 'Build the current web release first');

async function get(path, status = [200]) {
  const res = await fetch(new URL(path, 'https://kebabarium.com'), {
    redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(20000),
  });
  console.log(res.status, path);
  assert(status.includes(res.status), 'Unexpected HTTP status for ' + path);
  return res;
}

const health = await (await get('/api/health')).json();
assert(health.ok && health.env === 'production');
const cities = await (await get('/api/cities')).json();
assert(cities.length > 0);
for (const { slug } of cities) {
  assert(/^[a-z0-9-]+$/.test(slug));
  const html = await (await get('/' + slug)).text();
  assert(html.includes(main) && html.includes('city-start'), 'Check city shell for ' + slug);
}
const shell = await (await get('/admin?discover=lutsk')).text();
assert(shell.includes(main), 'Admin shell still references a different build');
await get('/api/admin/discover/sample?city=lutsk', [401, 403]);
for (const lang of ['uk', 'en', 'pl']) {
  const { finder } = await (await get('/i18n/' + lang + '.json')).json();
  assert(finder.branches && finder.verify && finder.branchAdded);
}
for (const name of [main, admin, ...files.filter((f) => f.startsWith('worker-'))]) {
  const asset = await get('/' + name);
  assert(asset.headers.get('content-type')?.includes('javascript'));
  assert((await asset.text()) === read('browser/' + name), 'Unexpected bundle ' + name);
}
console.log('Release verified', main, cities.map((city) => city.slug));
