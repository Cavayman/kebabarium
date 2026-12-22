import { discoveryCities, discoveryRows } from '@kebabarium/shared';
import { foursquareHit, scanFoursquare } from './foursquare';

const box = discoveryCities[0]!.bbox;
const row = {
  fsq_place_id: 'abcdef012345678901234567',
  latitude: 50.74,
  longitude: 25.33,
  name: 'Cafe',
  address: 'Test 11',
  fsq_category_labels: ['Dining and Drinking > Restaurants > Kebab Restaurant'],
  date_refreshed: '2022-04-30',
};

describe('Foursquare archive', () => {
  it('recognizes a category, preserves provenance and requires review even with a full address', () => {
    const hit = foursquareHit(row, box)!;
    expect(hit).toMatchObject({
      source: 'foursquare',
      ref: row.fsq_place_id,
      category: 'kebab_restaurant',
      refreshed: row.date_refreshed,
      version: '2025-02-06',
    });
    expect(discoveryRows([hit], [])[0]?.status).toEqual('check');
    expect(foursquareHit({ ...row, date_closed: '2022-05-10' }, box)).toBeUndefined();
    expect(foursquareHit({ ...row, latitude: 49.5 }, box)).toBeUndefined();
    expect(foursquareHit({ ...row, fsq_place_id: 'bad' }, box)).toBeUndefined();
  });
  it('keeps broad cuisine and brand signals in expanded mode', () => {
    const other = { ...row, fsq_category_labels: ['Dining > Middle Eastern Restaurant'] };
    expect(foursquareHit(other, box)).toBeUndefined();
    expect(foursquareHit(other, box, [])?.extra).toBe('menu');
    expect(foursquareHit({ ...other, name: 'LAFA' }, box, ['lafa'])?.extra).toBe('brand');
    expect(foursquareHit({ ...other, name: 'Шаурма', fsq_category_labels: null }, box)?.name).toBe('Шаурма');
  });
  it('refuses a full file when the server ignores Range', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { headers: { 'Content-Length': '10000000' } }))
      .mockResolvedValueOnce(new Response('full partition'));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(scanFoursquare(box)).rejects.toThrow('Foursquare archive unavailable');
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
