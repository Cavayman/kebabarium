import type { CityRow } from '../db/cities';
import { haversineM } from '../services/geo';
import { normalizeName } from './chains';
import { mentionsWrap, specialist } from './specialty';

interface Point { lat: number; lng: number }
interface OsmPoint { lat: number; lon: number }
interface Element extends Partial<OsmPoint> {
  id: number;
  type: string;
  center?: OsmPoint;
  tags?: Record<string, string>;
}
interface Existing extends Point { id: number; name: string; status: string }

export async function scanOsm(db: D1Database, city: CityRow, fetcher: typeof fetch = fetch) {
  const [west, south, east, north] = city.bbox;
  const box = [south, west, north, east].join(',');
  const query = `[out:json][timeout:20];(
    nwr["cuisine"~"kebab|kebap|shawarma|doner|döner",i](${box});
    nwr["name"~"шаурм|Шаурм|кебаб|Кебаб|донер|Донер|kebab|kebap|doner|döner|shawarma",i](${box});
  );out center 500;`;
  const res = await fetcher('https://ovp.dresel.systems/api/interpreter', {
    method: 'POST', body: new URLSearchParams({ data: query }),
    headers: { 'User-Agent': 'Kebabarium/1.0 (+https://kebabarium.oleg-kotsik.workers.dev)', Accept: 'application/json' },
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error('Overpass unavailable');
  const data = await res.json<{ elements: Element[]; remark?: string }>();
  if (data.remark || !Array.isArray(data.elements)) throw new Error('Incomplete Overpass result');
  const { results } = await db.prepare('SELECT id,name,lat,lng,status FROM places WHERE city_id = ?').bind(city.id).all<Existing>();
  const leads: Array<Point & { name: string; nearby: string[]; url: string }> = [];
  for (const el of data.elements) {
    const tags = el.tags ?? {};
    const name = (tags['name:uk'] || tags.name || tags.brand)?.trim();
    const { lat, lon: lng } = el.center ?? el;
    if (!name || !Number.isSafeInteger(el.id) || !['node','way','relation'].includes(el.type)) continue;
    if (lat == null || lng == null || !(lat >= south && lat <= north && lng >= west && lng <= east)) continue;
    if (tags.office || tags.disused === 'yes' || (tags.amenity && !['restaurant','fast_food','cafe','food_court'].includes(tags.amenity))) continue;
    const cuisine = tags.cuisine?.split(';')[0]?.trim() ?? '';
    if (!specialist(name, city.slug) && !/^(kebab|kebap|doner|döner|shawarma)$/i.test(cuisine)) continue;
    const norm = normalizeName(name);
    const point = { lat, lng };
    // Two brands often share one address. Only merge a nearby name match.
    if (results.some(p => normalizeName(p.name) === norm && haversineM(p, point) < 65)) continue;
    if (leads.some(p => normalizeName(p.name) === norm && haversineM(p, point) < 25)) continue;
    const nearby = results.filter(p => haversineM(p, point) < 40).map(p => p.name);
    leads.push({ name, lat, lng, nearby, url: `https://www.openstreetmap.org/${el.type}/${el.id}` });
  }
  return leads.sort((a,b) => a.nearby.length - b.nearby.length);
}

// Evidence for manual review only. Do not republish posts or silently undo an admin decision.
export async function scanReviews(db: D1Database, city: CityRow) {
  const { results } = await db.prepare(`
    SELECT p.id, p.name, p.address, substr(e.text,1,600) AS text
    FROM places p JOIN external_reviews e ON e.place_id = p.id
    WHERE p.city_id = ? AND p.status = 'hidden' AND e.text IS NOT NULL
    ORDER BY e.published_at DESC LIMIT 2500`).bind(city.id).all<{id:number; name:string; address:string|null; text:string}>();
  const hits = new Map<number, {name:string; address:string|null; texts:Set<string>}>();
  for (const {id,name,address,text} of results) {
    if (!mentionsWrap(text)) continue;
    if (!hits.has(id)) hits.set(id,{name,address,texts:new Set()});
    hits.get(id)!.texts.add(normalizeName(text));
  }
  return [...hits].map(([id,{name,address,texts}]) => ({id,name,address,mentions:texts.size}))
    .sort((a,b) => b.mentions-a.mentions);
}
