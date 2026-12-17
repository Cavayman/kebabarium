import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideTestI18n } from '../core/testing';
import { ConfigStore } from '../core/config.store';
import { CutPage } from './cut.page';

describe('Cut Kebab recovery', () => {
  const p = {id: 9123, name: 'Guest', guest: 1, items: [], skin: 0, cuts: 1000, revision: 227};
  const key = 'kb.round.' + p.id;
  const failure = {status:409, statusText:'Conflict'};
  async function open() {
    TestBed.configureTestingModule({providers: [
      provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideTestI18n(),
    ]});
    vi.spyOn(TestBed.inject(ConfigStore), 'load').mockResolvedValue();
    const http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(CutPage);
    const c = f.componentInstance;
    c.player.set(p);
    const start = c.begin();
    http.expectOne('/api/player/start').flush({...p, earned:0});
    await start;
    return {http, f, c};
  }
  afterEach(() => {
    localStorage.removeItem(key);
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('repairs an orphaned continuation from a reload without replaying its multiplier', async () => {
    localStorage.setItem(key, JSON.stringify({revision:227,taps:[35,36,1],delta:10,combo25:true}));
    const {http,c,f} = await open();
    const save = c.save();
    http.expectOne('/api/player').flush({error:{reason:'combo'}},failure);
    await Promise.resolve();
    http.expectOne('/api/player').flush(p);
    await Promise.resolve();
    const retry = http.expectOne('/api/player');
    expect(retry.request.body.taps).toEqual([1,2,1]);
    retry.flush({...p,revision:228,cuts:1003});
    expect(await save).toBe(true);
    expect(c.extra()).toBe(0);
    expect(c.error()).toBe('');
    expect(JSON.parse(localStorage.getItem(key)!).taps).toEqual([]);
    f.destroy();
    http.verify();
  });

  it('keeps new taps in flight, but never credits an ambiguous older revision twice', async () => {
    const {http,c,f} = await open();
    const perf = vi.spyOn(performance,'now').mockReturnValue(2000);
    c.slice();
    const save = c.save();
    perf.mockReturnValue(2200);
    c.slice();
    http.expectOne('/api/player').flush({error:{reason:'revision'}},failure);
    await Promise.resolve();
    http.expectOne('/api/player').flush({...p,revision:228,cuts:1001});
    await Promise.resolve();
    const retry = http.expectOne('/api/player');
    expect(retry.request.body).toMatchObject({revision:228,taps:[1]});
    retry.flush({...p,revision:229,cuts:1002});
    expect(await save).toBe(true);
    expect(c.cuts()).toBe(1002);
    f.destroy();
    http.verify();
  });

  it.each([20, 80, 125])('gives feedback for taps every %i ms and respects the budget', async interval => {
    const {http,c,f} = await open();
    const perf = vi.spyOn(performance, 'now');
    for (let ms = 0; ms < 1000; ms += interval) {
      perf.mockReturnValue(ms);
      c.slice();
    }
    expect(c.fast()).toBe(interval < 125);
    expect(c.streak()).toBeLessThanOrEqual(8);
    expect(c.streak()).toBeGreaterThanOrEqual(6);
    const save = c.save();
    http.expectOne('/api/player').flush({...p, revision:228, cuts:c.cuts()});
    await save;
    f.destroy();
    http.verify();
  });

  it('waits for the server budget before one automatic retry', async () => {
    vi.useFakeTimers();
    const {http,c,f} = await open();
    c.slice();
    const save = c.save();
    http.expectOne('/api/player').flush({error:{reason:'rate',retryAfter:2}},failure);
    expect(await save).toBe(false);
    expect(c.error()).toBe('cooldown');
    await vi.advanceTimersByTimeAsync(1999);
    http.verify();
    await vi.advanceTimersByTimeAsync(1);
    const retry = c.save();
    http.expectOne('/api/player').flush({...p,revision:228,cuts:1001});
    expect(await retry).toBe(true);
    f.destroy();
    http.verify();
  });
});
