import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { PMTiles } from 'pmtiles';
import {
  cleanFacts,
  extraSignal,
  foodCategory,
  insideCity,
  relevant,
  type City,
  type DiscoveryHit,
} from '@kebabarium/shared';

type Box = City['bbox'];
const latest = 'https://data.alltheplaces.xyz/runs/latest.json';
const host = 'https://alltheplaces-data.openaddresses.io/runs/';
const block = 128 * 1024;

// Neighbouring max-zoom tiles share archive pages. Share reads within one scan only.
function archive(version: string) {
  const url = host + version + '/output.pmtiles';
  const blocks = new Map<number, Promise<ArrayBuffer>>();
  async function read(start: number) {
    const res = await fetch(url, {
      redirect: 'error',
      headers: { Range: 'bytes=' + start + '-' + (start + block - 1) },
      signal: AbortSignal.timeout(20000),
    });
    if (res.status !== 206 || !res.headers.get('Content-Range')?.startsWith('bytes ' + start + '-')) {
      await res.body?.cancel();
      throw Error('AllThePlaces range unavailable');
    }
    return res.arrayBuffer();
  }
  return new PMTiles({
    getKey: () => url,
    async getBytes(offset, length) {
      if (length > 4 * 1024 * 1024) throw Error('Tile too large');
      const result = new Uint8Array(length);
      for (let pos = offset; pos < offset + length;) {
        const start = Math.floor(pos / block) * block;
        if (!blocks.has(start)) {
          if (blocks.size >= 40) throw Error('Archive read limit');
          blocks.set(start, read(start));
        }
        const data = new Uint8Array(await blocks.get(start)!);
        const chunk = data.subarray(pos - start, offset + length - start);
        if (!chunk.length) throw Error('Incomplete archive');
        result.set(chunk, pos - offset);
        pos += chunk.length;
      }
      return { data: result.buffer };
    },
  });
}

export async function allThePlacesRows(box: Box) {
  const response = await fetch(latest, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw Error('No release');
  const { run_id: version } = (await response.json()) as { run_id: string };
  if (!/^\d{4}(-\d\d){5}$/.test(version)) throw Error('Invalid release');
  const pm = archive(version);
  const { maxZoom: z } = await pm.getHeader();
  const [w, s, e, n] = box;
  const size = 2 ** z;
  const tx = (lng: number) => Math.floor(((lng + 180) / 360) * size);
  const ty = (lat: number) =>
    Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * size);
  const tiles: [number, number][] = [];
  for (let x = tx(w); x <= tx(e); x++)
    for (let y = ty(n); y <= ty(s); y++) {
      if (tiles.length >= 8192) throw Error('Coverage limit');
      tiles.push([x, y]);
    }
  const rows: { lat: number; lng: number; props: Record<string, unknown> }[] = [];
  for (let i = 0; i < tiles.length; i += 16) {
    await Promise.all(
      tiles.slice(i, i + 16).map(async ([x, y]) => {
        const tile = await pm.getZxy(z, x, y);
        if (!tile) return;
        const layer = new VectorTile(new PbfReader(new Uint8Array(tile.data))).layers['alltheplaces'];
        if (!layer) throw Error('Unexpected AllThePlaces layer');
        for (let j = 0; j < layer.length; j++) {
          const f = layer.feature(j);
          if (f.type !== 1) continue;
          const geom = f.toGeoJSON(x, y, z).geometry;
          if (geom.type !== 'Point') continue;
          const [lng, lat] = geom.coordinates as [number, number];
          if (insideCity(box, { lat, lng })) rows.push({ lat, lng, props: f.properties });
        }
      }),
    );
  }
  return { rows, version };
}

export async function findAllThePlaces(box: Box, brands?: string[]) {
  return selectAllThePlaces(await allThePlacesRows(box), brands);
}
export async function selectAllThePlaces(
  { rows, version }: Awaited<ReturnType<typeof allThePlacesRows>>,
  brands?:string[],
) {
  const hits = new Map<string, DiscoveryHit>();
  for (const { lat, lng, props: p } of rows) {
    const field = (k: string) => String(p[k] ?? '').trim();
    const name = field('name') || field('brand') || field('operator');
    const names = [name, field('brand'), field('name:uk'), field('name:en'), field('operator')].join(' ');
    const category = [field('amenity'), field('cuisine')].filter(Boolean).join(';');
    const spider = field('@spider');
    if (!spider || !name || field('disused') === 'yes' || field('abandoned') === 'yes') continue;
    const direct = relevant(names, category);
    const extra = !direct && brands ? extraSignal(names, category, brands) : undefined;
    if (!direct && !extra) continue;
    if (extra === 'brand' && !foodCategory(category)) continue;
    const address =
      field('addr:full') ||
      field('addr:street_address') ||
      [field('addr:street'), field('addr:housenumber')].filter(Boolean).join(' ');
    // A feature may also appear in an adjacent tile's buffer.
    const identity = [spider, field('ref') || [name, lat.toFixed(5), lng.toFixed(5)].join('|')];
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(identity)));
    const ref = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    hits.set(ref, {
      source: 'alltheplaces',
      ref,
      version,
      name,
      address,
      lat,
      lng,
      category,
      extra,
      datasets: [spider],
      facts: cleanFacts({ hours: p['opening_hours'], phone: p['phone'], website: p['website'] }),
    });
  }
  return [...hits.values()];
}
