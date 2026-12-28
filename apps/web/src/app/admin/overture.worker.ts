import { asyncBufferFromUrl, parquetReadObjects } from 'hyparquet';
import { decompress } from 'fzstd';
import { cleanFacts, extraSignal, foodCategory, insideCity, relevant, type City, type DiscoveryHit } from '@kebabarium/shared';

type Box = City['bbox'];
interface Link {
  href: string;
  rel: string;
  latest?: boolean;
}
interface Catalog {
  links: Link[];
}
interface Item {
  bbox: Box;
  assets: { aws: { href: string; 'file:size': number } };
}
interface RecordRow {
  id: string;
  geometry: { coordinates: [number, number] };
  names?: { primary?: string; common?: Record<string, string> };
  addresses?: { freeform?: string }[];
  sources: { dataset: string }[];
  taxonomy?: { primary?: string; alternate?: string[] };
  basic_category?: string;
  operating_status?: string;
  phones?: string[] | null;
  websites?: string[] | null;
  socials?: string[] | null;
}
const root = 'https://stac.overturemaps.org/';
const files = 'https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/';
async function stac<T>(url: string): Promise<T> {
  if (!url.startsWith(root)) throw Error('Unexpected STAC host');
  const res = await fetch(url, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw Error('STAC unavailable');
  return res.json();
}
async function scan(box: Box, brands?: string[]) {
  const [w, s, e, n] = box;
  const catalog = await stac<Catalog>(root + 'catalog.json');
  const version = catalog.links
    .find((l) => l.rel === 'child' && l.latest)
    ?.href.match(/\/(\d{4}-\d\d-\d\d\.\d+)\/catalog\.json$/)?.[1];
  if (!version) throw Error('Missing release');
  const collection = await stac<Catalog>(root + version + '/places/place/collection.json');
  const links = collection.links.filter((l) => l.rel === 'item');
  const hits = new Map<string, DiscoveryHit>();
  let covered = false;
  for (const link of links) {
    const {
      bbox: [x, y, X, Y],
      assets: { aws },
    } = await stac<Item>(link.href);
    if (w > X || s > Y || e < x || n < y) continue;
    if (!aws.href.startsWith(files)) throw Error('Unexpected data host');
    covered = true;
    // Never fall back to downloading a whole global partition.
    const file = await asyncBufferFromUrl({
      url: aws.href,
      byteLength: aws['file:size'],
      fetch: async (url, init) => {
        const res = await fetch(url, {
          ...init,
          credentials: 'omit',
          redirect: 'error',
          signal: AbortSignal.timeout(60000),
        });
        if (res.status !== 206) {
          await res.body?.cancel();
          throw Error('Missing range support');
        }
        return res;
      },
    });
    const rows = (await parquetReadObjects({
      file,
      compressors: { ZSTD: (bytes, length) => decompress(bytes, new Uint8Array(length)) },
      filter: {
        'bbox.xmax': { $gte: w },
        'bbox.xmin': { $lte: e },
        'bbox.ymax': { $gte: s },
        'bbox.ymin': { $lte: n },
      },
      columns: [
        'id',
        'geometry',
        'names',
        'addresses',
        'sources',
        'taxonomy',
        'basic_category',
        'operating_status',
        'phones',
        'websites',
        'socials',
      ],
    })) as unknown as RecordRow[];
    for (const r of rows) {
      const [lng, lat] = r.geometry.coordinates;
      const name = r.names?.primary ?? '';
      const category = [
        ...new Set([r.basic_category, r.taxonomy?.primary, ...(r.taxonomy?.alternate ?? [])].filter(Boolean)),
      ].join(';');
      if (!insideCity(box, { lng, lat }) || r.operating_status === 'permanently_closed') continue;
      const names = [name, ...Object.values(r.names?.common ?? {})].join(' ');
      const standard = relevant(names, category);
      const extra = !standard && brands ? extraSignal(names, category, brands) : undefined;
      if (!standard && !extra) continue;
      if (extra === 'brand' && !foodCategory(category)) continue;
      hits.set(r.id, {
        extra,
        source: 'overture',
        ref: r.id,
        version,
        name,
        lat,
        lng,
        category,
        address: r.addresses?.[0]?.freeform ?? '',
        datasets: [...new Set(r.sources.map((s) => s.dataset))],
        facts: cleanFacts({ phone: r.phones?.[0], website: r.websites?.[0], social: r.socials?.[0] }),
      });
    }
  }
  if (!covered) throw Error('No coverage');
  return [...hits.values()];
}

addEventListener('message', ({ data }: MessageEvent<Box | { box: Box; brands: string[] }>) => {
  const request = Array.isArray(data) ? scan(data) : scan(data.box, data.brands);
  void request.then(
    (rows) => postMessage(rows),
    () => postMessage(null),
  );
});
