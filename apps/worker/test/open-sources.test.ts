import { afterEach, describe, expect, it, vi } from 'vitest';
import { findOsm } from '../src/sync/open-sources';

const box: [number, number, number, number] = [25.23, 50.69, 25.43, 50.8];
const element = { type: 'node', id: 1, lat: 50.7, lon: 25.3, tags: { name: 'King Kebab' } };

describe('OpenStreetMap', () => {
  afterEach(() => vi.restoreAllMocks());
  it.each([
    ['outage', () => new Response(null, { status: 502 })],
    ['HTML error', () => new Response('<html>Error</html>')],
    ['partial data', () => Response.json({ elements: [{ ...element, id: 2 }], remark: 'timeout' })],
  ] as const)('recovers from %s without merging partial data', async (_, fail) => {
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(fail())
      .mockResolvedValueOnce(Response.json({ elements: [element] }));
    expect(await findOsm(box, 'https://example.org/api/interpreter?key=test')).toMatchObject([
      { ref: 'node/1' },
    ]);
    const targets = fetch.mock.calls.map(([url]) => new URL(String(url)));
    expect(targets.map((u) => u.host)).toEqual(['example.org', 'overpass.private.coffee']);
    expect(targets[0]?.searchParams.get('data')).toEqual(targets[1]?.searchParams.get('data'));
    expect(targets[1]?.searchParams.has('key')).toBe(false);
  });
  it('does not repeat invalid queries, oversized results or long throttling windows', async () => {
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 400 }))
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '60' } }))
      .mockResolvedValueOnce(Response.json({ elements: Array(3001).fill(null) }));
    for (let i = 1; i <= 3; i++) {
      await expect(findOsm(box)).rejects.toThrow();
      expect(fetch).toHaveBeenCalledTimes(i);
    }
  });
  it('stops after two failures instead of returning a false empty city', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('timeout'));
    await expect(findOsm(box)).rejects.toThrow('timeout');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
