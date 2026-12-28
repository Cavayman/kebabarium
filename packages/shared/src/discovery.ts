import type { SourceFacts } from './facts';
import type { City, PlaceStatus } from './types';

export type DiscoverySource = 'osm' | 'overture' | 'wikidata' | 'foursquare' | 'alltheplaces';
export function validReviewLink(url: string) {
  try {
    const target = new URL(url);
    return (
      url.length <= 500 &&
      target.protocol === 'https:' &&
      !target.username &&
      !target.password &&
      !target.port &&
      [
        'choiceqr.com',
        'glovoapp.com',
        'restaurantguru.com',
        'wolt.com',
        'ubereats.com',
        'misteram.com.ua',
        'top20.ua',
        'lutsk.eu',
        'ternopil.eu',
      ].some((site) => target.hostname === site || target.hostname.endsWith('.' + site))
    );
  } catch {
    return false;
  }
}
export interface Location {
  name: string;
  address: string | null;
  lat: number;
  lng: number;
}
export interface DiscoveryHit extends Location {
  extra?: 'brand' | 'menu';
  source: DiscoverySource;
  ref: string;
  category: string;
  version?: string;
  refreshed?: string;
  datasets?: string[];
  facts?: SourceFacts;
}
export interface CatalogEntry extends Location {
  id: number;
  status: PlaceStatus;
  sourceKey: string | null;
  /** Comma-separated keys of the open-data records that confirm this place. */
  confirmed?: string | null;
}
// Negative IDs belong to the selector. Only reviewed publication creates a real city.
export const discoveryCities: City[] = [
  {
    id: -1,
    slug: 'lutsk',
    name: 'Луцьк',
    nameEn: 'Lutsk',
    country: 'UA',
    center: { lat: 50.747, lng: 25.325 },
    zoom: 12.4,
    bbox: [25.23, 50.69, 25.43, 50.8],
    spots: 0,
  },
  {
    id: -2,
    slug: 'ternopil',
    name: 'Тернопіль',
    nameEn: 'Ternopil',
    country: 'UA',
    center: { lat: 49.5535, lng: 25.5948 },
    zoom: 12.4,
    bbox: [25.52, 49.5, 25.69, 49.61],
    spots: 0,
  },
];
export const comparisonTerms = [
  'шаурма',
  'кебаб',
  'донер',
  'shawarma',
  'kebab',
  'döner',
  'шаверма',
  'шавурма',
];
export interface DiscoveryStats {
  total: number;
  calls: number;
  queries: { term: string; count: number; added: number }[];
}
export interface DiscoverySample {
  leads?: { name: string; address: string; url: string }[];
  scannedAt: string;
  hits: DiscoveryHit[];
  sources: DiscoverySource[];
  brands: string[];
  google: DiscoveryStats | null;
}
export function suggestedBrands(slug: string) {
  return slug === 'lutsk' ? ['LAFA', 'Шашликян', 'Султан', 'Presto Pizza', 'CheLafa'] : [];
}
// Search hints, never venues. A brand alone is not evidence that a location serves kebabs.
export function branchHints(slug: string) {
  if (slug === 'lutsk')
    return ['Just Doner', 'Presto', 'Шаверма', 'Шавуха', 'Лафа', 'Haus M', 'Lavaш', 'Дамаск'];
  if (slug === 'ternopil')
    return [
      'Хан',
      'Khan',
      'Алі Баба',
      'Султан',
      'Sultan',
      'ЗОШ',
      'ZOSH',
      'КІТ',
      'Street Food Smak',
      'Вулична їжа Смак',
      'Купе',
      'SHA!',
      'Just Doner',
    ];
  return [];
}
function wordsOnly(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
export function branchTerms(
  seeds: string[],
  places: Pick<Location, 'name'>[],
  city: Pick<City, 'name' | 'nameEn' | 'slug'>,
) {
  const terms = new Map<string, string>();
  const cityNames = [city.name, city.nameEn ?? '', city.slug].map(wordsOnly);
  function add(value: string) {
    const term = value.trim();
    const key = wordsOnly(term);
    if (
      key.length < 3 ||
      term.length > 40 ||
      terms.size >= 48 ||
      terms.has(key) ||
      cityNames.includes(key) ||
      /^(?:перша|файна|тут|наша|наш|смачна|грузинська кухня|retro|urban|mr|king|just|the|best|royal|big|city|new|original|star|super|fresh|hot|house|street|food|fast food)$/u.test(
        key,
      ) ||
      /^(?:шаурма|шаверма|лаваш|kebab|кебаб|донер|doner|shawarma|кафе|гриль|fast food|food court|grill|pizza|піцерія)$/u.test(
        key,
      )
    )
      return;
    terms.set(key, term);
  }
  seeds.forEach(add);
  for (const { name } of places) {
    for (const part of name.split(/[/|]/u)) {
      const stripped = part.replace(
        /\s+(?:kebab|кебаб|шаурма|shawarma|шаверма|кухня шаурми|шаверма франшиза|kitchen)$/iu,
        '',
      );
      if (
        stripped !== part &&
        wordsOnly(stripped).length >= 3 &&
        !/^(?:i love|я люблю|fast food|там де їдять)$/u.test(wordsOnly(stripped))
      )
        add(stripped);
      if (!pattern.test(part) && !part.includes(',')) add(part);
    }
  }
  return [...terms.values()];
}
export function extraSignal(names: string, category: string, brands: string[]): DiscoveryHit['extra'] {
  const lower = names.normalize('NFKC').toLowerCase();
  if (/шавурм|шварм|шеверм|shav[ae]rma|shwarma|d[üu]r[üu]m|дюрюм|дьонер|gyros|гіро[сз]|гирос/iu.test(lower))
    return 'brand';
  const tokens = ' ' + wordsOnly(lower) + ' ';
  if (
    brands.some((b) => {
      const word = wordsOnly(b);
      return (
        word.length >= 3 &&
        (word.length === 3 ? tokens.trimStart().startsWith(word + ' ') : tokens.includes(' ' + word + ' '))
      );
    })
  )
    return 'brand';
  if (
    /^(?:лаваш|lavash|фалафель|falafel)(?:\s|$)/iu.test(lower.trim()) ||
    /(?:^|;)(?:turkish|middle_eastern|lebanese|falafel|gyros|shawarma|kebab)(?:_restaurant)?(?:;|$)/i.test(
      category,
    )
  )
    return 'menu';
  return undefined;
}
export function foodCategory(category: string) {
  return /restaurant|cafe|café|cafeteria|diner|fast_food|food_truck|food_court|pizzeria|sandwich|bistro|kebab|shawarma|bbq_joint|bakery|coffee_shop|snack_bar|falafel|deli\b|takeaway|turkish|middle_eastern|bar\b/i.test(
    category,
  );
}
export const searchTerms =
  'шаурм|шаурня|шаверм|шавух|шаварм|кеба[бп]|д[оьёө]н[еэ]р|дьонер|keba[bp]|d[oö]ner|shaw[ae]rma|shaurma|tantuni|тантуни|тантуні';
const pattern = new RegExp(searchTerms, 'iu');
export function signals(names: string, categories = '') {
  return [
    pattern.test(names) && 'name',
    pattern.test(categories) && 'category',
    /м[’ʼ' ]?ясо.{0,4}лаваш|fermali|на мангал|start stop|старт стоп/iu.test(names) && 'brand',
  ].filter(Boolean);
}
export function insideCity([w, s, e, n]: City['bbox'], p: Pick<Location, 'lng' | 'lat'>) {
  return p.lng >= w && p.lng <= e && p.lat >= s && p.lat <= n;
}
export function relevant(names: string, category: string) {
  const hits = signals(names, category);
  return (
    hits.includes('category') ||
    (hits.length > 0 &&
      !(/[\p{L}]doner|[\p{L}]донер|на мангалі/iu.test(names) && !/keba[bp]|кебаб/iu.test(names)))
  );
}
export function identity(name: string) {
  const raw = name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[♥❤]/gu, 'love')
    .replace(/[\s_.-]+(?:львів|lviv|луцьк|lutsk)$/u, '')
    .replace(/кебаб|kebap/gu, 'kebab')
    .replace(/донер|döner/gu, 'doner')
    .replace(/[^\p{L}\p{N}]+/gu, '');
  if (/^(?:i|я)(?:люблю|love)kebab$/u.test(raw)) return 'ilovekebab';
  if (/^(?:намангал(?:kebab(?:house)?)?|kebabhouseнамангал)$/u.test(raw)) return 'namangal';
  if (/^kebab(?:ця|tsia)$/u.test(raw)) return 'kebabtsia';
  return raw
    .replace(/^менkebab$/u, 'menkebab')
    .replace(/^kebabчик$/u, 'kebabchik')
    .replace(/^батяриkebab$/u, 'батярkebab')
    .replace(/^kebabчіліs$/u, 'kebabчіліс')
    .replace(/^kebab(.{4,})$/u, '$1kebab');
}
const generic = /^(?:(?:kebab|doner|shawarma|shaurma|шаурма|шаверма|гриль|grill|house|food|street))+$/u;
function brandKeys(name: string) {
  return name
    .split(/[\/|]/u)
    .map(identity)
    .filter((key) => key.length >= 3 && !generic.test(key));
}

const translit: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'h',
  ґ: 'g',
  д: 'd',
  е: 'e',
  є: 'ie',
  ж: 'zh',
  з: 'z',
  и: 'y',
  і: 'i',
  ї: 'i',
  й: 'i',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ь: '',
  ю: 'iu',
  я: 'ia',
};
const latin = (s: string) => s.replace(/[а-яіїєґ]/gu, (ch) => translit[ch] ?? ch);
function streetToken(word: string) {
  return latin(word.replace(/[’'ʼ]/gu, '')).replace(/^ye/u, 'ie').replace(/yi/gu, 'i').replace(/ya/gu, 'ia');
}
// Compare street names separately from trailing city, region and postal codes.
function addressParts(text?: string | null) {
  const value = (text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .split(/\s+\/\s+/u)[0]!;
  const number = /(?:^|[\s,])(\d{1,5}(?:[/-]\d+)?(?:[- ]?[a-zа-яіїєґ])?)(?=\s|,|$)/u.exec(value);
  const street = value
    .replace(number?.[0] ?? '', '')
    .split(',')[0]!
    .split(/[^\p{L}\d’']+/u)
    .filter(
      (word) =>
        word &&
        !/^(?:вулиця|вул|проспект|проїзд|площа|пл|street|st|avenue|ave|square|sq|vul|ul|ulica)$/u.test(word),
    )
    .map(streetToken)
    .join(' ')
    .replace(/^(?:akademika|hetmana) /u, '');
  return { number: number && latin(number[1]!.replace(/[- ](?=\p{L}$)/u, '')), street };
}
// Some sources omit the honoree's given name. Accept that only for nearby
// branches with the same brand, house number and a distinctive surname.
function shortStreet(a: string, b: string) {
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  const parts = long.split(' ');
  return (
    parts.length === 2 &&
    parts[1] === short &&
    short.length >= 6 &&
    /^(?:andriia|ivana|ievhena|vasylia|symona|mykoly|volodymyra|stepana|bohdana)$/u.test(parts[0]!)
  );
}
export function houseNumber(text?: string | null) {
  return addressParts(text).number ?? undefined;
}
export const sourceKey = (hit: Pick<DiscoveryHit, 'source' | 'ref'>) => hit.source + ':' + hit.ref;

export function comparePoint(a: Location, b: Location) {
  const dy = a.lat - b.lat,
    dx = a.lng - b.lng;
  // Only local comparisons (within a single city's bounding box).
  const meters = 111195 * Math.hypot(dy, dx * Math.cos(((a.lat + b.lat) * Math.PI) / 360));
  const distance = Math.round(meters);
  const far = { distance, kind: 'far' as const };
  if (meters > 125) return far;
  const first = addressParts(a.address),
    second = addressParts(b.address);
  const bothNumbers = first.number && second.number;
  if (bothNumbers && first.number !== second.number)
    return meters <= 75 ? { distance, kind: 'conflict' as const } : far;
  const streets = first.street && second.street;
  const sameAddress = !!(
    bothNumbers &&
    streets &&
    (first.street === second.street || (meters <= 35 && shortStreet(first.street, second.street)))
  );
  const keys = brandKeys(a.name);
  const sameBrand = brandKeys(b.name).some((key) => keys.includes(key));
  if (sameBrand && sameAddress) return { distance, kind: 'sameAddress' as const };
  if (sameBrand && streets && first.street !== second.street)
    return meters <= 75 ? { distance, kind: 'street' as const } : far;
  if (sameBrand && meters <= 50) return { distance, kind: 'match' as const };
  if (sameBrand) return { distance, kind: 'brand' as const };
  return meters <= 75 ? { distance, kind: 'near' as const } : far;
}
export function catalogMatches(hit: DiscoveryHit, entries: CatalogEntry[]) {
  return entries
    .flatMap((place) => {
      const linked = place.sourceKey === sourceKey(hit);
      const { kind, distance } = comparePoint(hit, place);
      if (!linked && kind === 'far') return [];
      return [
        {
          place,
          distance,
          kind: linked ? ('linked' as const) : kind,
          duplicate: linked || kind === 'match' || kind === 'sameAddress',
        },
      ];
    })
    .sort((a, b) => Number(b.duplicate) - Number(a.duplicate) || a.distance - b.distance);
}

export function discoveryRows(hits: DiscoveryHit[], entries: CatalogEntry[]) {
  return hits.map((hit) => {
    const matches = catalogMatches(hit, entries);
    const related = hits.flatMap((other) => {
      if (hit === other || Math.abs(hit.lat - other.lat) > 0.0012) return [];
      const { kind, distance } = comparePoint(hit, other);
      if (kind === 'far' || (kind === 'near' && distance > 30)) return [];
      return [{ other, kind, distance }];
    });
    const status: 'known' | 'check' | 'fresh' = matches.some((m) => m.duplicate)
      ? 'known'
      : hit.source === 'foursquare' ||
          hit.source === 'alltheplaces' ||
          matches.length ||
          related.length ||
          hit.extra ||
          (hit.category.includes(';') && !signals(hit.name).length) ||
          !brandKeys(hit.name).length ||
          !/\p{L}{2}/u.test(hit.address ?? '')
        ? 'check'
        : 'fresh';
    return { hit, key: sourceKey(hit), matches, related, status };
  });
}
