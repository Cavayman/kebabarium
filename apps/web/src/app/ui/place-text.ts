import type { PlaceSummary } from '@kebabarium/shared';

const POLISH_POSTCODE = /^\d{2}-\d{3}\b/;
const UKRAINIAN_REGION = /область$|^Україна$/;

/** Landmark, street and house number without the city, region, postcode and country; '' when there is no street. */
export function shortAddress(full: string | null | undefined): string {
  const parts = (full ?? '').split(',').map((part) => part.trim()).filter(Boolean);
  const postcode = parts.findIndex((part) => POLISH_POSTCODE.test(part));
  if (postcode >= 0) return parts.slice(0, postcode).join(', ');
  const region = parts.findIndex((part) => UKRAINIAN_REGION.test(part));
  // The city stands right before the region.
  if (region >= 0) return parts.slice(0, Math.max(0, region - 1)).join(', ');
  return parts.join(', ');
}

/** Every word of the query must occur in the name, address or district. */
export function matchesPlace(place: Pick<PlaceSummary, 'name' | 'address' | 'district'>, query: string): boolean {
  const text = [place.name, place.address, place.district].join(' ').toLowerCase();
  return query.trim().toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

export function routeUrl(at: { lat: number; lng: number }): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${at.lat},${at.lng}`;
}
