import {
  cleanFacts,
  extraSignal,
  insideCity,
  relevant,
  searchTerms,
  type DiscoveryHit,
  type City,
} from '@kebabarium/shared';

type Box = City['bbox'];
class ProviderError extends Error {
  constructor(
    readonly retryable: boolean,
    readonly delay = 0,
  ) {
    super('Provider unavailable');
  }
}
async function request<T>(url: string, params: Record<string, string>, timeout = 80000) {
  const target = new URL(url);
  for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value);
  const res = await fetch(target.href, {
    headers: { 'User-Agent': 'Kebabarium/1.0 (+https://kebabarium.com)', Accept: 'application/json' },
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) {
    const after = res.headers.get('Retry-After');
    const delay = !after ? 0 : /^\d+$/.test(after) ? Number(after) * 1000 : Date.parse(after) - Date.now();
    await res.body?.cancel();
    throw new ProviderError(res.status === 408 || res.status === 429 || res.status >= 500, delay);
  }
  return res.json<T>();
}
interface OsmObject {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}
interface OverpassResponse {
  elements: OsmObject[];
  remark?: string;
  osm3s?: { timestamp_osm_base: string };
}

// Only retry transient errors. A successful HTTP response with a runtime
// remark can contain partial data, including an apparently empty city.
const publicOverpass = 'https://overpass.private.coffee/api/interpreter';
async function overpass(query: string, endpoint: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      const server = attempt === 0 ? endpoint : publicOverpass;
      // The interpreter's query timeout excludes time spent waiting for a slot.
      // Keep the combined budget below 110 s, even on a cold upstream.
      const timeout = attempt ? 30000 : 75000;
      const data = await request<OverpassResponse>(server, { data: query }, timeout);
      if (data.remark || !Array.isArray(data.elements)) throw new ProviderError(true);
      if (data.elements.length > 3000) throw new ProviderError(false);
      return data;
    } catch (error) {
      if (attempt || (error instanceof ProviderError && !error.retryable)) throw error;
      const delay = Math.max(1200, error instanceof ProviderError ? error.delay : 0);
      if (!Number.isFinite(delay) || delay > 5000) throw error;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

export async function findOsm(box: Box, endpoint = publicOverpass, brands?: string[]) {
  const [w, s, e, n] = box;
  const expanded = brands ? 'nwr["amenity"~"^(fast_food|restaurant|cafe|food_court)$"];nwr["cuisine"];' : '';
  const query = `[out:json][timeout:38][bbox:${s},${w},${n},${e}];(
    ${expanded}
    nwr["cuisine"~"${searchTerms}",i];
    nwr["name"~"${searchTerms}|Fermali|Кебаб|Шаурм|Донер|На Мангал|Лаваш|Start Stop",i];
    nwr["brand"~"${searchTerms}",i];
  );out center 3001;`;
  const data = await overpass(query, endpoint);
  const hits: DiscoveryHit[] = [];
  for (const el of data.elements) {
    const t = el.tags ?? {},
      { lat, lon: lng } = el.center ?? el;
    if (
      lat == null ||
      lng == null ||
      !insideCity(box, { lat, lng }) ||
      !Number.isSafeInteger(el.id) ||
      !['node', 'way', 'relation'].includes(el.type)
    )
      continue;
    if (t.highway || t.railway || t.office || t.disused === 'yes' || t.abandoned === 'yes') continue;
    const category = t.cuisine ?? '';
    const names = [t.name, t.brand, t.alt_name, t['name:uk'], t['name:en']].join(' ');
    const standard = relevant(names, category);
    const extra = !standard && brands ? extraSignal(names, category, brands) : undefined;
    if (!standard && !extra) continue;
    hits.push({
      extra,
      source: 'osm',
      ref: el.type + '/' + el.id,
      name: t.name || t['name:uk'] || t.brand || '',
      lat,
      lng,
      category: category || t.amenity || '',
      address: [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '),
      version: data.osm3s?.timestamp_osm_base,
      facts: cleanFacts({
        hours: t.opening_hours,
        phone: t.phone ?? t['contact:phone'],
        website: t.website ?? t['contact:website'],
        social: t['contact:instagram'] ?? t['contact:facebook'],
      }),
    });
  }
  return hits;
}
export async function findWikidata(box: Box, brands?: string[]) {
  const [w, s, e, n] = box;
  // Interpolate only letters, digits and spaces into SPARQL's regular expression.
  const terms = (brands ?? [])
    .map((b) => b.replace(/[^\p{L}\p{N} ]/gu, ' ').trim())
    .filter((b) => b.length >= 3);
  const expressions = [searchTerms, ...terms].join('|');
  const query = `SELECT DISTINCT ?item ?label ?point WHERE {
    SERVICE wikibase:box {
      ?item wdt:P625 ?point .
      bd:serviceParam wikibase:cornerWest "Point(${w} ${s})"^^geo:wktLiteral ;
                      wikibase:cornerEast "Point(${e} ${n})"^^geo:wktLiteral .
    }
    ?item rdfs:label ?label .
    FILTER(LANG(?label) IN ("uk","en","pl","ru") && REGEX(STR(?label),"${expressions}","i"))
  } LIMIT 3001`;
  type Binding = Record<'item' | 'label' | 'point', { value: string }>;
  const { results } = await request<{ results: { bindings: Binding[] } }>(
    'https://query.wikidata.org/sparql',
    {
      query,
      format: 'json',
    },
  );
  if (results.bindings.length > 3000) throw Error('Incomplete result');
  const hits = new Map<string, DiscoveryHit>();
  for (const r of results.bindings) {
    const ref = r.item.value.split('/').pop()!;
    const coords = /^Point\(([-.\d]+) ([-.\d]+)\)$/.exec(r.point.value);
    const direct = relevant(r.label.value, '');
    const extra = !direct && brands ? extraSignal(r.label.value, '', brands) : undefined;
    if (!coords || !/^Q\d+$/.test(ref) || (!direct && !extra)) continue;
    const lng = Number(coords[1]),
      lat = Number(coords[2]);
    if (insideCity(box, { lat, lng }))
      hits.set(ref, {
        source: 'wikidata',
        extra,
        ref,
        name: r.label.value,
        lat,
        lng,
        address: null,
        category: '',
      });
  }
  return [...hits.values()];
}
