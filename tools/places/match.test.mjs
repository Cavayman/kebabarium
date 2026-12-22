import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare } from './match.mjs';
import { signals, inside, areas } from './sources.mjs';

function row(name, offset = 0, address = '', category = '') {
  return { id: name + offset, name, coord: [24, 49.84 + offset], address, hits: signals(name, category) };
}
const check = (left, right) =>
  compare([
    { source: 'osm', rows: left },
    { source: 'overture', rows: right },
  ]);
test('different queries can independently surface candidates', () => {
  assert.deepEqual(signals('Lafa', 'restaurant;doner_kebab_restaurant'), ['category']);
  assert.deepEqual(signals('На Мангал', ''), ['brand']);
  assert.deepEqual(signals('Döner', 'kebab'), ['name', 'category']);
  assert.deepEqual(signals('Кебабця', ''), ['name']);
  assert.equal(inside(areas.lviv, [24.01, 49.84]), true);
  assert.equal(inside(areas.lutsk, [24.01, 49.84]), false);
});
test('rejects spurious substrings', () => {
  assert.equal(
    check([row('Londoner School'), row('Курдонери'), row('Шашлик на мангалі')], []).rejected.length,
    3,
  );
});
test('recognizes aliases and repeated hits without merging separate branches', () => {
  const p = row('Я ♥ Кебаб');
  const r = check([p, p], [row('I Love Kebab/Я Люблю Кебаб', 0.0001), row('I Love Kebab', 0.01)]);
  assert.equal(r.matches.length, 1);
  assert.equal(r.unmatched.length, 1);
});
test('retains distinct venues, conflicting numbers and generic names for manual review', () => {
  for (const [a, b] of [
    [row('Royal Kebab'), row('King Kebab')],
    [row('Kebab'), row('Кебаб')],
    [row('I Love Kebab', 0, 'Пасічна 96'), row('Я люблю кебаб', 0.0001, '94В Pasichna Street')],
  ]) {
    const r = check([a], [b]);
    assert.equal(r.matches.length, 0);
    assert.equal(r.unmatched.length, 2);
    assert.equal(r.nearby.length, 1);
  }
});
test('never guesses which of two nearby branches corresponds to a single source record', () => {
  const r = check([row('Кебаб Шеф'), row('КебабШеф', 0.0002)], [row('КебабШеф', 0.0001)]);
  assert.equal(r.matches.length, 0);
  assert.equal(r.duplicates.length, 1);
  assert.equal(r.unmatched.length, 3);
});
test('conservative radius and category-only hits do not auto-match', () => {
  assert.equal(check([row('Döner Land')], [row('Doner Land', 0.00055)]).matches.length, 0);
  assert.equal(check([row('Lafa', 0, '', 'kebab')], [row('Lafa', 0, '', 'kebab')]).matches.length, 0);
});
