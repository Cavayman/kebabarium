import { sourceUrl, type DiscoverySource, type PlaceFacts } from '@kebabarium/shared';

export interface SourceRow {
  placeId: number;
  source: DiscoverySource;
  ref: string;
  hours: string | null;
  phone: string | null;
  website: string | null;
  social: string | null;
  checkedAt: string;
}

export const SOURCE_SELECT = `SELECT place_id AS placeId, source, ref, hours, phone, website, social, reviewed_at AS checkedAt FROM place_sources`;

/** The latest confirmation wins for each field on its own: one source may know the hours, another the phone. */
export function mergeFacts(rows: SourceRow[]): PlaceFacts | null {
  if (!rows.length) return null;
  const latest = [...rows].sort((a, b) => b.checkedAt.localeCompare(a.checkedAt));
  const pick = (key: 'hours' | 'phone' | 'website' | 'social') => latest.find((row) => row[key])?.[key] ?? null;
  return {
    hours: pick('hours'),
    phone: pick('phone'),
    website: pick('website'),
    social: pick('social'),
    sources: latest.map(({ source, ref, checkedAt }) => ({ source, url: sourceUrl(source, ref), checkedAt })),
  };
}
