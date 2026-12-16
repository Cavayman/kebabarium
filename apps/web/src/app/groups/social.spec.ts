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
    expect(standings([{ ...mine, nick: null }], { ...mine, nick: null }, false)[0]?.mine).toBe(false);
  });
  it('previews only the first day and never sends the preview as manual taps', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideTestI18n()],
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
    const put = http.expectOne('/api/player');
    expect(put.request.body.delta).toBe(0);
    put.flush({ ...p, revision: 4, cuts: 87100, paidAt: 90100, serverTime: 90100 });
    await saved;
    expect(c.pending()).toBe(0);
    expect(c.cuts()).toBe(87100);
    f.destroy();
    http.verify();
    localStorage.removeItem('kb.round.412');
  });
  it('parses bills in kopiykas without accepting fractional cents or exponents', () => {
    expect(amount('120,09')).toBe(12009);
    expect(amount('100000.00')).toBe(10000000);
    for (const input of ['Infinity', '-1', '1.123', '100000.01', '12e1', '']) expect(amount(input)).toBe(0);
  });
  it('levels up at complete wrap milestones', () => {
    expect([0, 9, 10, 39, 40, 90].map(level)).toEqual([1, 1, 2, 2, 3, 4]);
    expect(unlock.filter((x) => x <= 40)).toHaveLength(4);
  });
  it('sends a single batch, keeping cuts made during the request', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideTestI18n()],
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
    expect(req.request.body).toEqual({ revision: 0, delta: 1, skin: 0 });
    c.extra.update((n) => n + 1);
    req.flush({ ...p, revision: 1, cuts: 1 });
    await saving;
    expect(c.cuts()).toBe(2);
    const again = c.save();
    const retry = http.expectOne('/api/player');
    expect(retry.request.body.revision).toBe(1);
    retry.flush({ ...p, revision: 2, cuts: 2 });
    await again;
    expect(c.extra()).toBe(0);
    f.destroy();
    http.verify();
    localStorage.removeItem('kb.round.4321');
  });
});
