import { comparisonTerms, type City, type DiscoveryStats } from '@kebabarium/shared';
import { googlePlaces } from './google';

// Aggregate in memory only. No place details, ID persistence or catalogue import.
export async function compareGoogle(
  [west, south, east, north]: City['bbox'],
  key: string,
  reserve: () => Promise<void>,
): Promise<DiscoveryStats> {
  const service = googlePlaces(key);
  const bounds = { low: { latitude: south, longitude: west }, high: { latitude: north, longitude: east } };
  const all = new Set<string>();
  const queries: DiscoveryStats['queries'] = [];
  let calls = 0;
  for (const term of comparisonTerms) {
    const hits = new Set<string>();
    const start = all.size;
    let token: string | undefined;
    for (let page = 0; page < 3; page++) {
      await reserve();
      const { ids, nextPageToken } = await service.searchIds(term, bounds, token);
      calls++;
      for (const id of ids) {
        hits.add(id);
        all.add(id);
      }
      if (!nextPageToken) break;
      token = nextPageToken;
    }
    queries.push({ term, count: hits.size, added: all.size - start });
  }
  return { total: all.size, calls, queries };
}
