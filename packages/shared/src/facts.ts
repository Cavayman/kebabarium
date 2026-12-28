import { parseHours } from './hours';
import type { DiscoverySource } from './discovery';

/** Details an open source knows about a place. Absent means "not stated", never "none". */
export interface SourceFacts {
  hours?: string;
  phone?: string;
  website?: string;
  social?: string;
}
/** What the public card shows, with the origin of every confirmation. */
export interface PlaceFacts {
  hours: string | null;
  phone: string | null;
  website: string | null;
  social: string | null;
  sources: { source: DiscoverySource; url: string | null; checkedAt: string }[];
}

const SOCIAL_HOSTS = /(?:^|\.)(?:instagram|facebook|tiktok)\.com$/;

function webUrl(text: string): URL | null {
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : 'https://' + text);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !url.hostname.includes('.')) return null;
    return url.href.length <= 300 ? url : null;
  } catch {
    return null;
  }
}

function socialUrl(text: string): string | undefined {
  const handle = /^@?([a-z\d_.]{2,30})$/i.exec(text)?.[1];
  // A bare word is an Instagram handle; "instagram.com/name" also matches no handle because of its slash.
  if (handle && !/\.(?:com|ua|pl)$/i.test(handle)) return 'https://www.instagram.com/' + handle + '/';
  const url = webUrl(text);
  return url && SOCIAL_HOSTS.test(url.hostname) && url.pathname.length > 1 ? url.href : undefined;
}

/** Keeps only values that are safe to publish as a link, a phone number or a readable timetable. */
export function cleanFacts(raw: { [K in keyof SourceFacts]?: unknown }): SourceFacts | undefined {
  const text = (value: unknown) => (typeof value === 'string' ? value.split(/;(?=\s*(?:\+|http))/)[0]!.trim() : '');
  const facts: SourceFacts = {};
  const hours = typeof raw.hours === 'string' ? raw.hours.trim() : '';
  if (hours.length <= 200 && parseHours(hours)) facts.hours = hours;
  const phone = text(raw.phone).replace(/[^\d+]/g, '');
  if (/^\+?\d{9,15}$/.test(phone)) facts.phone = phone;
  const site = webUrl(text(raw.website));
  if (site && text(raw.website)) {
    if (SOCIAL_HOSTS.test(site.hostname)) facts.social = socialUrl(site.href);
    else facts.website = site.href;
  }
  const social = socialUrl(text(raw.social));
  if (social) facts.social = social;
  if (!facts.social) delete facts.social;
  return Object.keys(facts).length ? facts : undefined;
}

export const sourceUrl = (source: DiscoverySource, ref: string): string | null =>
  source === 'osm' ? 'https://www.openstreetmap.org/' + ref
    : source === 'wikidata' ? 'https://www.wikidata.org/wiki/' + ref
      : null;
