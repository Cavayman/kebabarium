import { CAPS, SYNC } from './config';

/** Everything the admin can tune about search and sync. Stored as JSON in `settings` under `search`. */
export interface SearchSettings {
  /** Google search keywords, each searched in every map tile. */
  queries: string[];
  /** Threads keywords, searched as "<keyword> <city name>". Empty turns Threads search off. */
  threadsQueries: string[];
  tileKm: number;
  maxPagesPerSearch: number;
  discoveryCallsPerRun: number;
  scanCallsPerRequest: number;
  refreshPerRun: number;
  threadsPerRun: number;
  deadNotSeenDays: number;
  deadNoActivityDays: number;
  /** Monthly call caps per SKU. */
  caps: Record<string, number>;
}

export type NumericSetting = Exclude<keyof SearchSettings, 'queries' | 'threadsQueries' | 'caps'>;

export const DEFAULT_SETTINGS: SearchSettings = {
  queries: [...SYNC.queries],
  threadsQueries: [...SYNC.queries],
  tileKm: SYNC.tileKm,
  maxPagesPerSearch: SYNC.maxPagesPerSearch,
  discoveryCallsPerRun: SYNC.discoveryCallsPerRun,
  scanCallsPerRequest: SYNC.scanCallsPerRequest,
  refreshPerRun: SYNC.refreshPerRun,
  threadsPerRun: SYNC.threadsPerRun,
  deadNotSeenDays: SYNC.deadNotSeenDays,
  deadNoActivityDays: SYNC.deadNoActivityDays,
  caps: { ...CAPS },
};

/** [min, max] per number. Integers except tileKm. */
export const BOUNDS: Record<NumericSetting, [number, number]> = {
  tileKm: [0.5, 5],
  maxPagesPerSearch: [1, 3], // Google returns at most 3 pages
  discoveryCallsPerRun: [0, 40],
  scanCallsPerRequest: [5, 45], // Workers Free: 50 outgoing fetches per request
  refreshPerRun: [0, 10],
  threadsPerRun: [0, 10],
  deadNotSeenDays: [7, 365],
  deadNoActivityDays: [30, 1095],
};

/** Highest allowed monthly cap per SKU: Google's free monthly amount, so a cap can never lead to a bill. */
export const CAP_MAX: Record<string, number> = {
  'places.text_search_ids': 100000, // free without limit; the cap only stops a runaway loop
  'places.details_pro': 5000,
  'places.details_enterprise_atmosphere': 1000,
  'threads.search': 3000,
};

/** Outgoing fetches one scheduled run may make (Workers Free allows 50; one is the Threads token refresh). */
const HOURLY_FETCH_LIMIT = 48;
const MAX_KEYWORDS = 12;
const KEY = 'search';

export type Validation = { ok: true; value: SearchSettings } | { ok: false; field: string; message: string };

function cleanList(list: unknown): string[] | null {
  if (!Array.isArray(list)) return null;
  const out: string[] = [];
  for (const raw of list) {
    if (typeof raw !== 'string') return null;
    const q = raw.trim().replace(/\s+/g, ' ');
    if (q && !out.some((o) => o.toLowerCase() === q.toLowerCase())) out.push(q);
  }
  return out;
}

/** Checks a complete settings object; returns the cleaned value or the first bad field. */
export function validateSettings(input: SearchSettings): Validation {
  const fail = (field: string, message: string): Validation => ({ ok: false, field, message });
  const queries = cleanList(input.queries);
  if (!queries || queries.length < 1 || queries.length > MAX_KEYWORDS) return fail('queries', `1–${MAX_KEYWORDS} keywords`);
  const threadsQueries = cleanList(input.threadsQueries);
  if (!threadsQueries || threadsQueries.length > MAX_KEYWORDS) return fail('threadsQueries', `0–${MAX_KEYWORDS} keywords`);
  for (const [field, list] of [['queries', queries], ['threadsQueries', threadsQueries]] as const) {
    if (list.some((q) => q.length < 2 || q.length > 40)) return fail(field, 'each keyword 2–40 characters');
  }
  const value: SearchSettings = { ...input, queries, threadsQueries, caps: { ...input.caps } };
  for (const [field, [min, max]] of Object.entries(BOUNDS) as Array<[NumericSetting, [number, number]]>) {
    const v = input[field];
    const int = field !== 'tileKm';
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (int && !Number.isInteger(v))) return fail(field, `${min}–${max}`);
  }
  if (value.discoveryCallsPerRun + value.refreshPerRun + value.threadsPerRun > HOURLY_FETCH_LIMIT) {
    return fail('discoveryCallsPerRun', `discovery + refresh + Threads per run ≤ ${HOURLY_FETCH_LIMIT}`);
  }
  for (const [sku, max] of Object.entries(CAP_MAX)) {
    const v = input.caps?.[sku];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > max) return fail(`caps.${sku}`, `0–${max}`);
    value.caps[sku] = v;
  }
  return { ok: true, value };
}

/** Saved settings merged over the defaults (new fields get their default). Invalid stored data falls back to the defaults. */
export async function loadSettings(db: D1Database): Promise<SearchSettings> {
  const row = await db.prepare(`SELECT value FROM settings WHERE key = ?`).bind(KEY).first<{ value: string }>();
  if (!row) return DEFAULT_SETTINGS;
  try {
    const saved = JSON.parse(row.value) as Partial<SearchSettings>;
    const r = validateSettings({ ...DEFAULT_SETTINGS, ...saved, caps: { ...DEFAULT_SETTINGS.caps, ...saved.caps } });
    return r.ok ? r.value : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Stores validated settings. New keywords or tile size start a fresh discovery pass from the city centre. */
export async function saveSettings(db: D1Database, next: SearchSettings): Promise<void> {
  const prev = await loadSettings(db);
  const stmts = [
    db
      .prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`)
      .bind(KEY, JSON.stringify(next)),
  ];
  if (prev.tileKm !== next.tileKm || prev.queries.join('\n') !== next.queries.join('\n')) {
    stmts.push(db.prepare(`DELETE FROM sync_cursor WHERE key LIKE 'discovery:%'`));
  }
  await db.batch(stmts);
}
