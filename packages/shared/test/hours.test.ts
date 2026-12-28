import { describe, expect, it } from 'vitest';
import { openState, parseHours, weekRows } from '../src/hours';

const at = (iso: string) => new Date(iso);
describe('opening hours', () => {
  it('reads weekly rules and leaves anything unusual unknown', () => {
    expect(weekRows(parseHours('Mo-Su 09:00-21:00')!)).toEqual([{ from: 0, to: 6, hours: '09:00–21:00' }]);
    expect(weekRows(parseHours('Mo-Fr 10:00-20:00, Sa,Su 11:00-19:00; PH off')!)).toEqual([
      { from: 0, to: 4, hours: '10:00–20:00' }, { from: 5, to: 6, hours: '11:00–19:00' }]);
    expect(weekRows(parseHours('10:00-22:00; Su off')!)[1]).toEqual({ from: 6, to: 6, hours: '' });
    expect(weekRows(parseHours('Mo-Su,PH 10:00-22:00')!)).toEqual([{ from: 0, to: 6, hours: '10:00–22:00' }]);
    for (const text of ['', null, 'sunrise-sunset', 'Mo-Su 10:00+', 'Jan-Mar Mo-Su 10:00-20:00', 'Mo 99:00-10:00', 'off'])
      expect(parseHours(text)).toBeNull();
  });
  it('uses the local clock, including after midnight', () => {
    const late = parseHours('Mo-Sa 11:00-02:00; Su off')!;
    // Tuesday 00:30 in Kyiv is Monday 22:30 UTC in winter.
    expect(openState(late, at('2026-12-28T22:30:00Z'), 'Europe/Kyiv')).toEqual({ open: true, until: '02:00' });
    expect(openState(late, at('2026-12-29T00:30:00Z'), 'Europe/Kyiv')).toEqual({ open: false, opens: '11:00', inDays: 0 });
    // Sunday noon: next opening is on Monday.
    expect(openState(late, at('2026-12-27T10:00:00Z'), 'Europe/Kyiv')).toEqual({ open: false, opens: '11:00', inDays: 1 });
    const day = parseHours('Mo-Su 10:00-22:00')!;
    expect(openState(day, at('2026-12-28T08:30:00Z'), 'Europe/Kyiv').open).toBe(true);
    expect(openState(day, at('2026-12-28T08:30:00Z'), 'Europe/Warsaw').open).toBe(false);
    expect(openState(parseHours('24/7')!, at('2026-12-28T01:00:00Z'), 'Europe/Kyiv')).toEqual({ open: true, until: null });
  });
});
