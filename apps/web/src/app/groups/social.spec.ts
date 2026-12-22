import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTestI18n } from '../core/testing';
import { ConfigStore } from '../core/config.store';
import { amount } from './room';
import { level, unlock } from './player';
import { CutPage, standings } from './cut.page';

describe('Social game', () => {
  it('ranks ties equally and counts the extra cut needed to pass a friend', () => {
    const mine = { nick: 'Chef', skin: 0, cuts: 10 };
    const rows = standings(
      [
        { nick: 'Buddy', skin: 1, cuts: 17 },
        { nick: 'Tie', skin: 2, cuts: 10 },
        { nick: 'Slow', skin: 3, cuts: 8 },
      ],
      mine,
      true,
    );
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 2, 4]);
    expect(rows.map((r) => r.delta)).toEqual([7, 0, 0, -2]);
    expect(rows[0]!.actor.name).toBe('Appa');
    expect(rows.filter((r) => r.mine)).toHaveLength(1);
    const tied = standings(
      [
        { ...mine, tag: 'other', nick: null },
        { ...mine, tag: 'self', nick: null, cuts: 7 },
      ],
      { ...mine, tag: 'self' },
      false,
    );
    expect(tied.map((r) => [r.mine, r.nick, r.cuts])).toEqual([
      [false, null, 10],
      [true, 'Chef', 10],
    ]);
    expect(standings([{ ...mine, nick: null }], { ...mine, nick: null }, false)[0]?.mine).toBe(
      false,
    );
  });
  it('previews only the first day and never sends the preview as manual taps', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestI18n(),
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(ConfigStore), 'load').mockResolvedValue();
    const f = TestBed.createComponent(CutPage),
      c = f.componentInstance;
    const p = {
      id: 412,
      name: 'Shift',
      guest: 1,
      items: [],
      skin: 0,
      revision: 3,
      cuts: 100,
      auto: 1,
      paidAt: 100,
      rookie: 700,
      wages: 60,
    };
    c.player.set(p);
    c.clock.set(90100);
    expect(c.pending()).toBe(87000);
    expect(c.balance()).toBe(87030);
    expect(c.remaining('rookie')).toBe(0);
    const saved = c.save();
    const claim = http.expectOne('/api/player/start');
    expect(claim.request.body).toEqual({});
    claim.flush({ ...p, earned: 87000, cuts: 87100, paidAt: 90100, serverTime: 90100 });
    await saved;
    expect(c.pending()).toBe(0);
    expect(c.cuts()).toBe(87100);
    // The desktop has already collected the next hour and made some cuts.
    const start = c.begin();
    http.expectOne('/api/player/start').flush({
      ...p, earned: 87000, cuts: 87100, paidAt: 90100, serverTime: 90100,
    });
    await start;
    expect(c.welcome()).toBe(87000);
    f.componentRef.setInput('active',false);
    f.detectChanges();
    document.dispatchEvent(new Event('visibilitychange'));
    http.expectNone('/api/player/start');
    f.componentRef.setInput('active',true);
    f.detectChanges();
    expect(c.welcome()).toBe(0);
    const resumed = c.save();
    http.expectOne('/api/player/start').flush({
      ...p, revision: 4, earned: 0, cuts: 90750, paidAt: 93700, serverTime: 93700,
    });
    await resumed;
    expect(c.welcome()).toBe(0);
    expect(c.cuts()).toBe(90750);
    expect(c.pending()).toBe(0);
    expect(c.player()?.revision).toBe(4);
    document.dispatchEvent(new Event('visibilitychange'));
    const offline = c.save();
    http.expectOne('/api/player/start').error(new ProgressEvent('error'));
    expect(await offline).toBe(false);
    expect(c.welcome()).toBe(0);
    expect(c.cuts()).toBe(90750);
    f.destroy();
    http.verify();
    localStorage.removeItem('kb.round.412');
  });
  it('shows every machine and charges only the active part of each contract', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestI18n(),
      ],
    });
    vi.spyOn(TestBed.inject(ConfigStore), 'load').mockResolvedValue();
    const f = TestBed.createComponent(CutPage),
      c = f.componentInstance;
    c.player.set({
      id: 44,
      name: 'Test',
      guest: 1,
      items: [],
      skin: 0,
      revision: 0,
      cuts: 0,
      paidAt: 100,
      auto: 5,
      line: 5,
      neon: 1,
      sauce: 1,
      rookie: 120,
      rookie2: 107,
      rookie3: 130,
      rookie4: 140,
    });
    c.clock.set(105);
    expect(c.cost('rookie')).toBeUndefined();
    expect(c.ovens()).toBe(15);
    expect(c.crew().length).toBe(4);
    c.clock.set(110);
    expect(c.remaining('rookie')).toBe(10);
    expect(c.rate()).toBe(24);
    expect(c.pending()).toBe(254);
    expect(c.cost('rookie')).toBe(60);
    c.player.set(null);
    f.destroy();
  });
  it('parses bills in kopiykas without accepting fractional cents or exponents', () => {
    expect(amount('120,09')).toBe(12009);
    expect(amount('100000.00')).toBe(10000000);
    for (const input of ['Infinity', '-1', '1.123', '100000.01', '12e1', ''])
      expect(amount(input)).toBe(0);
  });
  it('levels up at complete wrap milestones', () => {
    expect([0, 9, 10, 39, 40, 90].map(level)).toEqual([1, 1, 2, 2, 3, 4]);
    expect(unlock.filter((x) => x <= 40)).toHaveLength(4);
  });
  it('stacks combo heat and the eighth slice and preserves a fully upgraded account on save', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestI18n(),
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(ConfigStore), 'load').mockResolvedValue();
    const f = TestBed.createComponent(CutPage),
      c = f.componentInstance;
    const p = {
      id: 4322,
      name: 'Chef',
      guest: 1,
      items: [],
      skin: 2,
      revision: 4,
      cuts: 15007,
      shopCredit: 9999,
      power: 5,
      auto: 5,
    };
    c.player.set(p);
    const start = c.begin();
    http.expectOne('/api/player/start').flush({ ...p, earned: 0 });
    await start;
    let now = 1000;
    const timer = vi.spyOn(performance, 'now').mockImplementation(() => now);
    try {
      for (let i = 0; i < 7; i++) {
        c.slice();
        now += 180;
      }
      expect(c.golden()).toBe(true);
      c.slice();
      expect(c.golden()).toBe(false);
      expect(c.earned()).toBe(104);
      expect(c.portions()).toBe(11);
      now += 180;
      c.slice();
      expect(c.earned()).toBe(52);
      expect(c.heat()).toBe(2);
      const saving = c.save();
      const put = http.expectOne('/api/player');
      expect(put.request.body).toEqual({
        revision: 4,
        delta: 0,
        skin: 2,
        taps: [1, 2, 3, 4, 5, 6, 7, 8, 9],
      });
      put.flush({ ...p, revision: 5, cuts: 15423 });
      await saving;
      expect(c.balance()).toBe(15423 + 9999 - 11080);
      expect([c.cuts(), c.auto(), c.power()]).toEqual([15423, 5, 5]);
      now += 1300;
      c.slice();
      expect(c.heat()).toBe(1);
      expect(c.earned()).toBe(26);
      const retry = c.save();
      const again = http.expectOne('/api/player');
      expect(again.request.body.taps).toEqual([1]);
      again.flush({ ...p, revision: 6, cuts: 15449 });
      await retry;
    } finally {
      timer.mockRestore();
      f.destroy();
      localStorage.removeItem('kb.round.4322');
    }
    http.verify();
  });
  it('sends a single batch, keeping cuts made during the request', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTestI18n(),
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(ConfigStore), 'load').mockResolvedValue();
    const f = TestBed.createComponent(CutPage);
    const c = f.componentInstance;
    const p = { id: 4321, name: 'Chef', guest: 1, items: [], skin: 0, revision: 0, cuts: 0 };
    c.player.set(p);
    const start = c.begin();
    http.expectOne('/api/player/start').flush({ ...p, earned: 0 });
    await start;
    c.slice();
    const saving = c.save();
    expect(c.save()).toBe(saving);
    const req = http.expectOne('/api/player');
    expect(req.request.body).toEqual({ revision: 0, delta: 0, skin: 0, taps: [1] });
    const next = vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 200);
    c.slice();
    next.mockRestore();
    req.flush({ ...p, revision: 1, cuts: 1 });
    await saving;
    expect(c.cuts()).toBe(2);
    const again = c.save();
    const retry = http.expectOne('/api/player');
    expect(retry.request.body.revision).toBe(1);
    expect(retry.request.body.taps).toEqual([2]);
    retry.flush({ ...p, revision: 2, cuts: 2 });
    await again;
    expect(c.extra()).toBe(0);
    f.destroy();
    http.verify();
    localStorage.removeItem('kb.round.4321');
  });
});
