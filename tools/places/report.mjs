import { readFileSync, writeFileSync } from 'node:fs';
import { areas } from './sources.mjs';
import { compare } from './match.mjs';

const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const render = (
  r,
) => `<b>${esc(r.name || 'Без назви')}</b><br>${esc(r.address || 'Адреси немає')}<small>${esc(r.category)} · ${esc(r.hits.join(' + '))}</small>
<small>${esc(
  r.coord
    .slice()
    .reverse()
    .map((x) => x.toFixed(5))
    .join(', '),
)} · ${esc(r.key)}</small>`;
const panels = Object.entries(areas).map(([city, box]) => {
  const feeds = ['osm', 'overture'].map((source) => {
    const data = JSON.parse(readFileSync('results/' + city + '-' + source + '.json', 'utf8'));
    if (data.city !== city || data.source !== source || String(data.bbox) !== String(box))
      throw Error('Re-scan ' + city + ' ' + source);
    return data;
  });
  const { matches, unmatched, rejected, nearby, duplicates, candidates } = compare(feeds);
  const byKey = new Map(candidates.map((r) => [r.key, r]));
  const summary = {
    city,
    osm: feeds[0].rows.length,
    overture: feeds[1].rows.length,
    matches: matches.length,
    unmatched: unmatched.length,
    rejected: rejected.length,
    duplicates: duplicates.length,
  };
  console.log(summary);
  writeFileSync(
    'results/' + city + '-comparison.json',
    JSON.stringify({ summary, matches, unmatched, rejected, nearby, duplicates }, null, 2),
  );
  const row = (
    r,
    reason,
    other,
    distance,
  ) => `<tr><td>${esc(reason)}${distance == null ? '' : ' · ' + distance + ' м'}</td>
    <td>${render(r)}</td><td>${other ? render(other) : ''}</td></tr>`;
  const pair = (edge, reason) => row(byKey.get(edge.a), reason, byKey.get(edge.b), edge.meters);
  return `<section><h2>${city === 'lviv' ? 'Львів' : 'Луцьк'} · ${matches.length} ймовірних пар</h2>
    <p>OSM · ${summary.osm} записів (${esc(feeds[0].timestamp)}) &nbsp; Overture · ${summary.overture} (реліз ${esc(feeds[1].release)})</p>
    <p>Без пари · ${unmatched.length} &nbsp; Відсіяно · ${rejected.length} &nbsp; Можливі дублі в одному джерелі · ${duplicates.length}</p>
    <table><thead><tr><th>Статус</th><th>Запис</th><th>Порівняння</th></tr></thead><tbody>
    ${matches.map((e) => pair(e, 'Ймовірний збіг')).join('')}
    ${unmatched
      .map((r) => {
        const edges = [...duplicates, ...nearby].filter((e) => [e.a, e.b].includes(r.key));
        const edge = edges.find((e) => e.conflict) ?? edges[0];
        return row(r, r.reason, edge && byKey.get(edge.a === r.key ? edge.b : edge.a), edge?.meters);
      })
      .join('')}
    ${rejected.map((r) => row(r, 'Відсіяно')).join('')}</tbody></table></section>`;
});
writeFileSync(
  'results/review.html',
  `<!doctype html><html lang="uk"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Кебабаріум · Звірка закладів</title>
<style>
body{margin:0 auto;max-width:1120px;padding:24px;background:#14131b;color:#f8f7fb;font:15px/1.5 system-ui}
h2,a{color:#ffc37e}small{display:block;color:#b6b1c8}table{border-collapse:collapse;table-layout:fixed;width:100%}
th,td{vertical-align:top;text-align:left;padding:12px;border-bottom:1px solid #464254;overflow-wrap:anywhere}
th:first-child{width:22%}tr:nth-child(odd){background:#211f2b}
input{position:sticky;top:8px;width:100%;padding:14px;border:1px solid #ffc37e;border-radius:12px;background:#211e2c;color:white;font:inherit}
@media(max-width:600px){body{padding:10px}thead{display:none}tr:not([hidden]),td{display:block}td:empty{display:none}td:first-child{color:#ffc37e}}
</style><h1>Кебабаріум · Звірка закладів</h1>
<p>Внутрішня вибірка за прямокутними межами. Кожна пара потребує перевірки. У рядках без пари справа показано можливий конфлікт або сусідній запис, який може повторюватися.</p>
<p><a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors · ODbL</a> ·
<a href="https://docs.overturemaps.org/attribution/">Overture Maps · джерела й ліцензії</a></p>
<input type="search" placeholder="Пошук за назвою, адресою, джерелом чи статусом" aria-label="Пошук">
${panels.join('')}<script>
document.querySelector('input').addEventListener('input',event=>{
  const q=event.target.value.trim().toLowerCase();
  for(const tr of document.querySelectorAll('tbody tr'))tr.hidden=!tr.textContent.toLowerCase().includes(q);
});
</script></html>`,
);
