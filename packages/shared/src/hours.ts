/** Opening hours in OpenStreetMap's notation. Only plain weekly rules are read; anything else is "unknown", never a guess. */
const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const DAY = '(?:Mo|Tu|We|Th|Fr|Sa|Su)';
const DAY_LIST = `${DAY}(?:-${DAY})?(?:\\s*,\\s*${DAY}(?:-${DAY})?)*`;
const TIME = '\\d{1,2}:\\d{2}-\\d{1,2}:\\d{2}';
const RULE = new RegExp(`^(?:(${DAY_LIST})\\s*:?\\s+)?(${TIME}(?:\\s*,\\s*${TIME})*|off|closed)$`);

/** Minutes from midnight; a closing time after midnight is larger than 1440. */
export type Interval = [from: number, to: number];
/** Monday first. */
export type Week = Interval[][];

function dayIndexes(list: string): number[] {
  return list.split(',').flatMap((part) => {
    const [from, to] = part.trim().split('-').map((day) => DAYS.indexOf(day));
    if (to === undefined) return [from!];
    const days = [];
    for (let day = from!; ; day = (day + 1) % 7) {
      days.push(day);
      if (day === to) return days;
    }
  });
}

function interval(text: string): Interval | null {
  const [h1, m1, h2, m2] = text.split(/[:-]/).map(Number) as [number, number, number, number];
  if (h1 > 23 || h2 > 26 || m1 > 59 || m2 > 59) return null;
  const from = h1 * 60 + m1;
  const to = h2 * 60 + m2;
  return [from, to <= from ? to + 1440 : to];
}

export function parseHours(text: string | null | undefined): Week | null {
  const value = (text ?? '').trim();
  if (!value) return null;
  if (value === '24/7') return DAYS.map(() => [[0, 1440]]);
  const week: Week = DAYS.map(() => []);
  // "Mo-Fr 10:00-20:00, Sa 11:00-19:00" separates rules with a comma.
  const rules = value.replace(/,\s*PH\b|\bPH\s*,\s*/g, '').replace(new RegExp(`(?<=\\d),\\s*(?=${DAY})`, 'g'), ';').split(';');
  let known = false;
  for (const raw of rules) {
    const rule = raw.trim();
    if (!rule) continue;
    if (/^PH\s+\S+$/.test(rule)) continue; // Public holidays are outside a weekly timetable.
    const match = RULE.exec(rule);
    if (!match) return null;
    const days = match[1] ? dayIndexes(match[1]) : DAYS.map((_, day) => day);
    const times = /^(?:off|closed)$/.test(match[2]!) ? [] : match[2]!.split(',').map((t) => interval(t.trim()));
    if (times.includes(null)) return null;
    for (const day of days) week[day] = times as Interval[];
    known = true;
  }
  return known && week.some((day) => day.length) ? week : null;
}

export const clock = (minutes: number): string =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export const timeZone = (country: string | null | undefined): string => (country === 'PL' ? 'Europe/Warsaw' : 'Europe/Kyiv');

export type OpenState =
  | { open: true; until: string | null }
  | { open: false; opens: string; inDays: number };

/** Whether the timetable says "open" at `now`, read in the city's own time zone. */
export function openState(week: Week, now: Date, zone: string): OpenState {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  const today = DAYS.findIndex((day) => parts['weekday']!.startsWith(day));
  const minute = Number(parts['hour']) * 60 + Number(parts['minute']);
  if (week.every((day) => day.some(([from, to]) => from === 0 && to === 1440))) return { open: true, until: null };
  for (const [day, at] of [[today, minute], [(today + 6) % 7, minute + 1440]] as const) {
    const current = week[day]!.find(([from, to]) => at >= from && at < to);
    if (current) return { open: true, until: clock(current[1]) };
  }
  for (let inDays = 0; inDays <= 7; inDays++) {
    const starts = week[(today + inDays) % 7]!.map(([from]) => from).filter((from) => inDays > 0 || from > minute);
    if (starts.length) return { open: false, opens: clock(Math.min(...starts)), inDays };
  }
  return { open: false, opens: '', inDays: 0 };
}

/** Consecutive days with the same hours, for a short timetable. Day indexes start at Monday. */
export function weekRows(week: Week): { from: number; to: number; hours: string }[] {
  const rows: { from: number; to: number; hours: string }[] = [];
  week.forEach((day, index) => {
    const hours = day.map(([from, to]) => (from === 0 && to === 1440 ? '00:00–24:00' : `${clock(from)}–${clock(to)}`)).join(', ');
    const last = rows.at(-1);
    if (last?.hours === hours) last.to = index;
    else rows.push({ from: index, to: index, hours });
  });
  return rows;
}
