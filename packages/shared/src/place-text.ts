import type { PlaceSummary } from './types';

const POLISH_POSTCODE = /^(\d{2}-\d{3})\s*(.*)$/;
const UKRAINIAN_REGION = /область$|oblast$|^Україна$/;

const split = (full: string | null | undefined) =>
  (full ?? '').split(',').map((part) => part.trim()).filter(Boolean);

/** Landmark, street and house number without the city, region, postcode and country; '' when there is no street. */
export function shortAddress(full: string | null | undefined): string {
  const parts = split(full);
  const postcode = parts.findIndex((part) => POLISH_POSTCODE.test(part));
  if (postcode >= 0) return parts.slice(0, postcode).join(', ');
  const region = parts.findIndex((part) => UKRAINIAN_REGION.test(part));
  // The city stands right before the region.
  if (region >= 0) return parts.slice(0, Math.max(0, region - 1)).join(', ');
  return parts.join(', ');
}

/** The town written in the address: a suburb on the city's map keeps its own name. Null when the address names none. */
export function addressTown(full: string | null | undefined): string | null {
  const parts = split(full);
  for (const part of parts) {
    const polish = POLISH_POSTCODE.exec(part);
    if (polish) return polish[2] || null;
  }
  const region = parts.findIndex((part) => UKRAINIAN_REGION.test(part));
  const town = region > 0 ? parts[region - 1]! : null;
  return town && !/\d/.test(town) ? town : null;
}

/** The town to show for a place: the city's own label, unless the address says it is a suburb. */
export function placeTown(address: string | null | undefined, city: { name: string; nameEn?: string | null }, label: string): string {
  const written = addressTown(address);
  const plain = (s: string | null | undefined) => s?.replace(/['’ʼ]/g, '').toLowerCase();
  return !written || plain(city.name) === plain(written) || plain(city.nameEn) === plain(written) ? label : written;
}

/** Name with the street: branches of one chain are told apart by it. */
export function placeHeading(place: { name: string; address: string | null }): string {
  return [place.name, shortAddress(place.address)].filter(Boolean).join(', ');
}

/** Every word of the query must occur in the name, address or district. */
export function matchesPlace(place: Pick<PlaceSummary, 'name' | 'address' | 'district'>, query: string): boolean {
  const text = [place.name, place.address, place.district].join(' ').toLowerCase();
  return query.trim().toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

export function routeUrl(at: { lat: number; lng: number }): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${at.lat},${at.lng}`;
}
