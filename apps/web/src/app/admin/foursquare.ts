import { asyncBufferFromUrl, parquetReadObjects } from 'hyparquet';
import { cleanFacts, extraSignal, foodCategory, insideCity, relevant, type City, type DiscoveryHit } from '@kebabarium/shared';
import { fsqPartitions, fsqRelease } from './foursquare-index';

type Box = City['bbox'];
interface Place {
  fsq_place_id: string;
  name: string;
  latitude: number;
  longitude: number;
  address?: string | null;
  fsq_category_labels?: string[] | null;
  date_closed?: string | null;
  date_refreshed?: string | null;
  tel?: string | null;
  website?: string | null;
  instagram?: string | null;
}

export function foursquareHit(place: Place, box: Box, brands?: string[]): DiscoveryHit | undefined {
  const { fsq_place_id: ref, latitude: lat, longitude: lng } = place;
  if (place.date_closed || !insideCity(box, { lat, lng }) || !/^[a-f0-9]{24}$/.test(ref)) return;
  const name = place.name?.trim() ?? '';
  const category = (place.fsq_category_labels ?? [])
    .map((label) => label.split('>').pop()!.trim().toLowerCase().replace(/\s+/g, '_'))
    .join(';');
  const direct = relevant(name, category);
  const extra = !direct && brands ? extraSignal(name, category, brands) : undefined;
  if (!direct && !extra) return;
  if (extra === 'brand' && !foodCategory(category)) return;
  return {
    source: 'foursquare',
    ref,
    lat,
    lng,
    name,
    category,
    extra,
    version: fsqRelease,
    refreshed: place.date_refreshed || undefined,
    address: place.address?.trim() || null,
    facts: cleanFacts({ phone: place.tel, website: place.website, social: place.instagram }),
  };
}

export async function scanFoursquare(box: Box, brands?: string[]) {
  const [w, s, e, n] = box;
  const files = fsqPartitions.filter(([, x, y, X, Y]) => w <= X && e >= x && s <= Y && n >= y);
  if (!files.length) throw Error('No Foursquare partition');
  const hits = new Map<string, DiscoveryHit>();
  for (const [id] of files) {
    const file = await asyncBufferFromUrl({
      url: 'https://data.source.coop/fused/fsq-os-places/' + fsqRelease + '/places/' + id + '.parquet',
      fetch: async (url, init) => {
        const res = await fetch(url, {
          ...init,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          redirect: 'error',
          signal: AbortSignal.timeout(60000),
        });
        // Reject full-file responses before hyparquet can buffer an entire partition.
        if (res.status !== (init?.method === 'HEAD' ? 200 : 206)) {
          await res.body?.cancel();
          throw Error('Foursquare archive unavailable');
        }
        return res;
      },
    });
    const rows = (await parquetReadObjects({
      file,
      filter: { latitude: { $gte: s, $lte: n }, longitude: { $gte: w, $lte: e } },
      columns: [
        'fsq_place_id',
        'name',
        'latitude',
        'longitude',
        'address',
        'fsq_category_labels',
        'date_closed',
        'date_refreshed',
        'tel',
        'website',
        'instagram',
      ],
    })) as unknown as Place[];
    for (const row of rows) {
      const hit = foursquareHit(row, box, brands);
      if (hit) hits.set(hit.ref, hit);
    }
  }
  return [...hits.values()];
}
