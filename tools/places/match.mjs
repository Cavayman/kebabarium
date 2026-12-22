// Conservative hypotheses only. Keep every source ID for manual inspection.
import { identity, comparePoint } from '../../packages/shared/src/discovery.ts';
function distance([x, y], [X, Y]) {
  const rad = Math.PI / 180;
  return (
    12742000 *
    Math.asin(
      Math.sqrt(
        Math.sin(((y - Y) * rad) / 2) ** 2 +
          Math.cos(y * rad) * Math.cos(Y * rad) * Math.sin(((x - X) * rad) / 2) ** 2,
      ),
    )
  );
}
function reject(r) {
  const weakName = /[\p{L}]doner|[\p{L}]донер/iu.test(r.name) && !/keba[bp]|кебаб/iu.test(r.name);
  const weakBrand = /^.*на мангалі/iu.test(r.name) && !r.hits.includes('name');
  return (!r.hits.includes('category') && (weakName || weakBrand)) || r.status === 'permanently_closed';
}
function risk(r) {
  if (!r.name) return 'Немає назви';
  if (r.hits.length === 1 && r.hits[0] === 'category') return 'Лише категорія';
  if (/^(kebab|шаурма|донер|kebabhouse|donerkebab|донерkebab|doner)$/u.test(identity(r.name)))
    return 'Загальна назва';
  if (/food_delivery_service/.test(r.category)) return 'Перевірити фізичну точку';
  return '';
}
export function compare(feeds) {
  const rejected = [],
    candidates = [],
    seen = new Set();
  for (const { source, rows } of feeds)
    for (const r of rows) {
      const key = source + ':' + r.id;
      if (seen.has(key)) continue;
      seen.add(key);
      const row = { ...r, key, source };
      (reject(r) ? rejected : candidates).push(row);
    }
  const taken = new Set(),
    pairs = [],
    nearby = [],
    duplicates = [];
  for (const [i, a] of candidates.entries())
    for (const b of candidates.slice(i + 1)) {
      const meters = distance(a.coord, b.coord);
      if (meters > 125) continue;
      const { kind } = comparePoint(
        { ...a, lng: a.coord[0], lat: a.coord[1] },
        { ...b, lng: b.coord[0], lat: b.coord[1] },
      );
      if (kind === 'far') continue;
      const same = (kind === 'match' || kind === 'sameAddress') && !risk(a) && !risk(b);
      const edge = { a: a.key, b: b.key, meters: Math.round(meters) };
      if (kind === 'conflict') {
        nearby.push({ ...edge, conflict: 'Різні номери будинків' });
        continue;
      }
      if (a.source === b.source) {
        if (same) duplicates.push(edge);
      } else if (same) pairs.push(edge);
      else if (kind === 'brand' || kind === 'street' || meters <= 30) nearby.push(edge);
    }
  // Do not silently pick one of multiple possible branches.
  const ambiguous = new Set([...duplicates.flatMap((e) => [e.a, e.b])]);
  const endpoints = pairs.flatMap((e) => [e.a, e.b]);
  for (const key of endpoints) if (endpoints.indexOf(key) !== endpoints.lastIndexOf(key)) ambiguous.add(key);
  const matches = [];
  for (const edge of pairs) {
    if (ambiguous.has(edge.a) || ambiguous.has(edge.b)) nearby.push(edge);
    else {
      matches.push(edge);
      taken.add(edge.a);
      taken.add(edge.b);
    }
  }
  const unmatched = candidates
    .filter((r) => !taken.has(r.key))
    .map((r) => ({
      ...r,
      reason:
        risk(r) ||
        nearby.find((e) => e.conflict && [e.a, e.b].includes(r.key))?.conflict ||
        (ambiguous.has(r.key)
          ? 'Можливий дубль'
          : nearby.some((e) => [e.a, e.b].includes(r.key))
            ? 'Поруч інший запис'
            : 'Потрібне підтвердження'),
    }));
  return { matches, unmatched, rejected, nearby, duplicates, candidates };
}
