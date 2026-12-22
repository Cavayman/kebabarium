import { mkdirSync, writeFileSync } from 'node:fs';
import { areas, inside, osm, overture, wikidata } from './sources.mjs';

mkdirSync('results', { recursive: true });
const release = process.env.OVERTURE_RELEASE ?? '2026-12-16.0';
const source = process.argv[2];
function save(city, key, data) {
  const rows = data.rows.filter((r) => inside(areas[city], r.coord));
  const result = { city, source: key, bbox: areas[city], fetched: new Date().toISOString(), ...data, rows };
  writeFileSync('results/' + city + '-' + key + '.json', JSON.stringify(result, null, 2));
  console.log(city, key, rows.length);
}
async function run(key) {
  if (key === 'overture') {
    const data = await overture(release);
    for (const city of Object.keys(areas)) save(city, key, data);
  } else {
    for (const [city, box] of Object.entries(areas)) {
      try {
        save(city, key, await { osm, wikidata }[key](box));
      } catch (err) {
        console.error(city, key, err);
        process.exitCode = 1;
      }
    }
  }
}
const keys = ['overture', 'osm'];
if (source === 'wikidata') keys.push(source);
if (source && !keys.includes(source)) throw Error('Expected ' + keys.join(', '));
await Promise.all((source ? [source] : keys).map(run));
