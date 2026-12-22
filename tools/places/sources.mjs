import { asyncBufferFromUrl, parquetMetadataAsync, parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { signals, searchTerms as terms } from '../../packages/shared/src/discovery.ts';
export { signals };

export const areas = { lutsk: [25.23, 50.69, 25.43, 50.8], lviv: [23.88, 49.75, 24.15, 49.92] };
const agent = 'Kebabarium-Pilot/1.0 (https://kebabarium.com)';
const intersects = ([x, y, X, Y], [w, s, e, n]) => w <= X && s <= Y && e >= x && n >= y;
export const inside = ([w, s, e, n], [x, y]) => x >= w && x <= e && y >= s && y <= n;
async function json(url) {
  const response = await fetch(url, { headers: { 'User-Agent': agent }, signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw Error(new URL(url).hostname + ' HTTP ' + response.status);
  return response.json();
}

export async function overture(release) {
  if (!/^\d{4}-\d{2}-\d{2}\.\d+$/.test(release)) throw Error('Invalid release');
  const catalog = await json('https://stac.overturemaps.org/' + release + '/places/place/collection.json');
  const result = [];
  for (const link of catalog.links.filter((l) => l.rel === 'item')) {
    const item = await json(link.href);
    const boxes = Object.values(areas).filter((b) => intersects(b, item.bbox));
    if (!boxes.length) continue;
    const asset = item.assets.aws;
    const file = await asyncBufferFromUrl({
      url: asset.href,
      byteLength: asset['file:size'],
      requestInit: { signal: AbortSignal.timeout(240000) },
    });
    const metadata = await parquetMetadataAsync(file);
    const filter = {
      $or: boxes.map(([w, s, e, n]) => ({
        'bbox.xmax': { $gte: w },
        'bbox.xmin': { $lte: e },
        'bbox.ymax': { $gte: s },
        'bbox.ymin': { $lte: n },
      })),
    };
    const rows = await parquetReadObjects({
      file,
      metadata,
      compressors,
      filter,
      columns: [
        'id',
        'geometry',
        'names',
        'addresses',
        'sources',
        'taxonomy',
        'basic_category',
        'operating_status',
        'confidence',
      ],
    });
    console.log(item.id, rows.length, 'Overture rows in pilot areas');
    for (const r of rows) {
      const name = r.names?.primary ?? '';
      const category = [r.basic_category, r.taxonomy?.primary, ...(r.taxonomy?.alternate ?? [])]
        .filter(Boolean)
        .join(';');
      const hits = signals(
        [name, ...(r.names?.common ? Object.values(r.names.common) : [])].join(' '),
        category,
      );
      if (!hits.length) continue;
      result.push({
        id: r.id,
        name,
        coord: r.geometry.coordinates,
        address: r.addresses?.[0]?.freeform,
        category,
        hits,
        datasets: [...new Set(r.sources.map((s) => s.dataset))],
        status: r.operating_status,
        confidence: r.confidence,
      });
    }
  }
  return { release, rows: result };
}

export async function osm(box) {
  const [w, s, e, n] = box;
  const q =
    '[out:json][timeout:50][bbox:' +
    [s, w, n, e].join(',') +
    '];(' +
    'nwr["amenity"~"^(restaurant|fast_food|cafe|food_court|pub|bar)$"];' +
    'nwr["cuisine"];nwr["name"~"' +
    terms +
    '|Fermali|Кебаб|Шаурм|Донер|На Мангал|Лаваш",i];);out center;';
  const endpoint = process.env.OVERPASS_URL || 'https://overpass.private.coffee/api/interpreter';
  const data = await json(endpoint + '?' + new URLSearchParams({ data: q }));
  if (data.remark) throw Error(data.remark);
  const rows = [];
  for (const p of data.elements) {
    const t = p.tags,
      point = p.center ?? p;
    const hits = signals([t.name, t['name:uk'], t['name:en'], t.brand, t.alt_name].join(' '), t.cuisine);
    if (hits.length && !t.highway && !t.railway)
      rows.push({
        id: p.type + '/' + p.id,
        name: t.name ?? t.brand ?? '',
        coord: [point.lon, point.lat],
        address: [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '),
        category: t.cuisine,
        amenity: t.amenity,
        hits,
      });
  }
  return { timestamp: data.osm3s.timestamp_osm_base, rows };
}

export async function wikidata([w, s, e, n]) {
  const query = `SELECT DISTINCT ?item ?label ?point WHERE {
    SERVICE wikibase:box {
      ?item wdt:P625 ?point .
      bd:serviceParam wikibase:cornerWest "Point(${w} ${s})"^^geo:wktLiteral ;
                      wikibase:cornerEast "Point(${e} ${n})"^^geo:wktLiteral .
    }
    ?item rdfs:label ?label .
    FILTER(LANG(?label) IN ("uk","en","pl","ru") && REGEX(STR(?label),"${terms}","i"))
  }`;
  const data = await json(
    'https://query.wikidata.org/sparql?' + new URLSearchParams({ query, format: 'json' }),
  );
  const rows = new Map();
  for (const r of data.results.bindings) {
    const id = r.item.value.split('/').at(-1);
    const coord = r.point.value.match(/-?\d+(?:\.\d+)?/g).map(Number);
    rows.set(id, { id, name: r.label.value, coord, hits: ['name'] });
  }
  return { rows: [...rows.values()] };
}
