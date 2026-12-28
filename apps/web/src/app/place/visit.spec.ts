import { TestBed } from '@angular/core/testing';
import { AWAY_MS, VisitStore } from './visit.store';

describe('VisitStore', () => {
  beforeEach(() => { localStorage.removeItem('kb.trip.v1'); vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); localStorage.removeItem('kb.trip.v1'); });
  const store = () => { TestBed.resetTestingModule(); return TestBed.inject(VisitStore); };
  const back = () => document.dispatchEvent(new Event('visibilitychange'));

  it('asks once, only after a real absence', () => {
    const visits = store();
    visits.going({ id: 7, name: 'Doner' }, 'lviv');
    vi.advanceTimersByTime(AWAY_MS - 1000);
    back();
    expect(visits.asking()).toBeNull();
    vi.advanceTimersByTime(2000);
    back();
    expect(visits.asking()).toMatchObject({ id: 7, name: 'Doner', city: 'lviv' });
    visits.answered();
    expect(visits.asking()).toBeNull();
    expect(store().asking()).toBeNull();
  });
  it('still asks after the page was reloaded, but not a day later', () => {
    store().going({ id: 7, name: 'Doner' }, 'lviv');
    vi.advanceTimersByTime(AWAY_MS);
    expect(store().asking()?.id).toBe(7);
    vi.advanceTimersByTime(24 * 3600_000);
    expect(store().asking()).toBeNull();
  });
  it('ignores a damaged record', () => {
    localStorage.setItem('kb.trip.v1', '{"id":"x"}');
    expect(store().asking()).toBeNull();
  });
});
