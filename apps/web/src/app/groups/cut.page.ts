import {BuddyArt} from './buddy';
import {companions,locateOnce,type Buddy} from './companions';
import type {PlaceDetail} from '@kebabarium/shared';
import { FirstTip } from '../ui/first-tip';
import { Orders } from './orders';
import { launch } from '../core/launch';
import { Graphics } from '../ninja/graphics';
import { ArcadeGear } from './arcade-gear';
import { Kitchen } from './kitchen';
import {
  Component,
  ChangeDetectionStrategy,
  DestroyRef,
  computed,
  input,
  linkedSignal,
  effect,
  inject,
  signal,
  ElementRef,
  viewChild,
  untracked,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { TranslocoDirective } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { StageComponent } from '../ninja/stage.component';
import { SliceSound, spitScene, scenes } from './spit-effects';
import { Ninja } from '../ninja/ninja';
import { AuthStore } from '../auth/auth.store';
import { AuthUiStore } from '../auth/auth-ui.store';
import { ConfigStore } from '../core/config.store';
import { grillPending, grillRate, PlayerStore, level, mascot, skins, unlock, type Player } from './player';
import type { roast } from './grill';
import { ApiService } from '../core/api.service';
import {
  grillCosts,
  upgrades,
  comboHeat,
  comboSteps,
  sliceUnits,
  slicePower,
  batchTaps,
  shiftSlots,
  grillSpent,
  type GrillUpgrade,
  workers,
  shifts,
  type Shift,
} from '@kebabarium/shared';

interface Racer {
  badge?: string | null;
  tag?: string;
  id?: number;
  nick: string | null;
  cuts: number;
  skin: number;
  mine?: boolean;
}
type League = 'global' | 'friends';
interface Scores {
  at: number;
  results: Racer[];
}
export function standings(rows: Racer[], mine: Racer, privateLeague: boolean) {
  const entries = rows.map((r) => ({
    ...r,
    mine: !privateLeague && !!mine.tag && mine.tag === r.tag,
  }));
  if (privateLeague) entries.push({ ...mine, mine: true });
  for (const r of entries)
    if (r.mine) {
      r.nick = mine.nick;
      r.cuts = mine.cuts;
      r.skin = mine.skin;
    }
  entries.sort((a, b) => b.cuts - a.cuts);
  let rank = 1;
  return entries.map((r, i) => {
    if (i && entries[i - 1]!.cuts !== r.cuts) rank = i + 1;
    return { ...r, rank, delta: r.cuts - mine.cuts, actor: mascot(r.skin, r.cuts) };
  });
}
@Component({
  selector: 'kb-cut',
  imports: [BuddyArt, FirstTip, ArcadeGear, Kitchen, RouterLink, StageComponent, Ninja, TranslocoDirective],
  templateUrl: './cut.page.html',
  styleUrls: ['./cut.page.scss', './fever.scss','./passport.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CutPage {
  readonly Math = Math;
  readonly Infinity = Infinity;
  readonly turn = (angle: number) => angle + Math.PI / 2;
  private store = inject(PlayerStore);
  private auth = inject(AuthStore);
  private ui = inject(AuthUiStore);
  private http = inject(HttpClient);
  private route = inject(ActivatedRoute).snapshot;
  readonly city =
    this.route.paramMap?.get('city') || this.route.queryParamMap.get('city') || 'lviv';
  readonly stamp = Number(this.route.queryParamMap.get('stamp'));
  readonly stampPlace = signal<PlaceDetail|null>(null);
  readonly note = signal('');
  readonly current = computed(()=>this.player()?.items.find(i=>i.id===this.stampPlace()?.id));
  readonly buddies = computed(()=>companions(this.player()?.items??[]));
  private buddyKey = computed(()=>'kb.buddy.'+this.player()?.id);
  private choice = linkedSignal(()=>{
    const key=this.buddyKey();
    try{return localStorage.getItem(key)}catch{return null}
  });
  readonly activeBuddy = computed(()=>{
    const id=this.choice();
    if(id==='none')return null;
    const list=this.buddies().filter(x=>x.open);
    return (list.find(x=>x.id===id)??list.at(-1))?.id;
  });
  equip(id:Buddy|'none'){
    if(id!=='none'&&!this.buddies().some(b=>b.id===id&&b.open))return;
    this.choice.set(id);
    try{localStorage.setItem(this.buddyKey(),id)}catch{}
    this.change('cook');
  }
  private api = inject(ApiService);
  readonly tab = signal(
    this.stamp || this.route.queryParamMap.get('book') ? 'book' : this.route.queryParamMap.get('league') === 'friends' ? 'race' : 'cook',
  );
  readonly player = this.store.player;
  readonly nick = signal('');
  readonly valid = computed(() => /^[\p{L}\p{N}_.-]{2,24}$/u.test(this.nick().trim()));
  readonly busy = signal(false);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly ready = signal(false);
  readonly grilled = signal(false);
  readonly streak = signal(0);
  readonly upgrades = upgrades;
  readonly stages = [1, 2, 3, 4, 5];
  price(value: number) {
    return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009');
  }
  readonly lava = computed(() => this.player()?.lava ?? 0);
  readonly kitsune = computed(() => this.player()?.kitsune ?? 0);
  readonly solar = computed(() => this.player()?.solar ?? 0);
  readonly spent = computed(() => grillSpent(this.player() ?? {}));
  readonly icons = { auto: '⚙', power: '⚡', line: '🔥', neon: '✧', sauce: '🌶️', lava: '🌋', kitsune: '🦊', solar: '☀️' };
  readonly line = computed(() => this.player()?.line ?? 0);
  readonly neon = computed(() => this.player()?.neon ?? 0);
  readonly sauce = computed(() => this.player()?.sauce ?? 0);
  readonly ovens = computed(() => this.auto() + 2 * this.line());
  readonly baseRate = computed(() => grillRate(this.player() ?? {cuts:0}));
  readonly aura = computed(() =>
    this.neon()
      ? ['', '#45ffe8', '#ff61c8', '#ab83ff', '#48d5ff', '#ffd352'][this.neon()]
      : ['#ff9945', '#ffa537', '#ff5f38', '#ff5ba9', '#b077ff', '#45efff'][this.power()],
  );
  readonly earned = signal(0);
  readonly flash = signal(0);
  readonly auto = computed(() => this.player()?.auto ?? 0);
  readonly power = computed(() => this.player()?.power ?? 0);
  readonly workers = workers;
  readonly shifts = shifts;
  readonly crew = computed(() => workers.flatMap((k) => this.deadlines(k).map(() => k)));
  readonly served = signal(0);
  readonly sparks = signal<number[]>([]);
  private strike = 0;
  readonly passiveHit = signal(false);
  readonly heatColor = computed(
    () => ['', '#ffab41', '#ff7037', '#ff4988', '#72ecff'][this.heat()] ??
      (this.heat() === comboSteps.length ? '#ffdb60' : 'hsl(' + (184 + this.heat() * 8) + ' 95% 74%)'),
  );
  readonly portions = signal(0);
  readonly golden = computed(() => this.streak() % 8 === 7);
  readonly strength = computed(() =>
    slicePower(this.power(), this.line(), this.neon(), this.sauce(), this.kitsune()),
  );
  readonly heat = computed(() => comboHeat(this.streak()));
  readonly nextHit = computed(() => this.strength() * sliceUnits(this.streak() + 1));
  readonly nextStage = computed(() => comboSteps[this.heat()] ?? 0);
  readonly comboWindow = computed(() => {
    const start = Math.max(0, Math.min(this.heat() - 3, comboSteps.length - 5));
    return comboSteps.slice(start, start + 5).map((step, i) => ({ step, multiplier: start + i + 1 }));
  });
  // Bound the existing flame height and rotation separately from the reward.
  readonly fireScale = computed(() => Math.min(4, this.heat()) + Math.max(0, this.heat() - 4) / 21);
  // A snapshot of the pending run positions is sent together. Taps arriving
  // during a save remain in the next batch, including their combo position.
  private taps: number[] = [];
  private legacy = 0;
  readonly critical = signal(false);
  readonly spices = [0, 1, 2, 3, 4, 5, 6];
  readonly staffIcons = { rookie: '🐣', regular: '🧑‍🍳', ace: '🥷' };
  readonly welcome = signal(0);
  readonly clock = signal(0);
  private offset = 0;
  readonly league = signal<League>(
    this.route.queryParamMap.get('league') === 'friends' ? 'friends' : 'global',
  );
  private boards = signal<Partial<Record<League, Scores>>>({});
  private requests = new Set<League>();
  private lastCheck = { global: 0, friends: 0 };
  readonly board = computed(() => this.boards()[this.league()]);
  readonly snapshotTime = computed(() => new Date(this.board()?.at ?? 0).toLocaleTimeString());
  readonly scoreError = signal<League | null>(null);
  readonly top = computed(() =>
    standings(
      this.board()?.results ?? [],
      {
        nick: this.player()?.guest ? this.player()!.name : (this.auth.me()?.nickname ?? null),
        tag: this.player()?.tag,
        badge: this.player()?.badge,
        cuts: this.cuts(),
        skin: this.skin(),
      },
      this.league() === 'friends',
    ),
  );
  readonly position = computed(() => this.top().filter((r) => r.delta > 0).length + 1);
  readonly nearest = computed(() =>
    this.top()
      .filter((r) => r.delta > 0)
      .at(-1),
  );
  switchLeague(key: League) {
    this.league.set(key);
    void this.scores();
  }
  private async scores() {
    const key = this.league(),
      id = this.player()?.id;
    if (
      !this.active() || !id ||
      this.tab() !== 'race' ||
      document.hidden ||
      this.requests.has(key) ||
      Date.now() - this.lastCheck[key] < 30000
    )
      return;
    this.requests.add(key);
    try {
      await this.save();
      if (
        !this.active() || document.hidden ||
        this.tab() !== 'race' ||
        key !== this.league() ||
        id !== this.player()?.id
      )
        return;
      this.lastCheck[key] = Date.now();
      const data = await firstValueFrom(
        this.http.get<Scores>(key === 'friends' ? '/api/player/friends' : '/api/grill/top'),
      );
      if (id !== this.player()?.id) return;
      this.boards.update((b) => ({ ...b, [key]: data }));
      if (this.scoreError() === key) this.scoreError.set(null);
    } catch {
      this.scoreError.set(key);
      this.boards.update((b) => ({ ...b, [key]: undefined }));
    } finally {
      this.requests.delete(key);
    }
  }
  private sync(data: Player) {
    this.offset = (data.serverTime ?? 0) * 1000 - Date.now();
    this.clock.set(data.serverTime ?? 0);
    this.player.set(data);
  }
  deadlines(k: Shift) {
    return shiftSlots(k)
      .map((s) => this.player()?.[s] ?? 0)
      .filter((t) => t > this.clock())
      .sort((a, b) => a - b);
  }
  remaining(k: Shift) {
    return (this.deadlines(k)[0] ?? this.clock()) - this.clock();
  }
  duration(n: number) {
    return [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]
      .map((x) => String(x).padStart(2, '0'))
      .join(':');
  }
  readonly rate = computed(() =>
    this.crew().reduce((r, k) => r + shifts[k].rate + this.sauce(), this.baseRate()),
  );
  readonly pending = computed(() => grillPending(this.player(),this.clock()));
  readonly balance = computed(
    () =>
      this.cuts() +
      (this.player()?.shopCredit ?? 0) -
      (this.player()?.wages ?? 0) -
      this.spent(),
  );
  cost(kind: GrillUpgrade | Shift) {
    if (kind === 'ace' || kind === 'regular' || kind === 'rookie')
      return this.deadlines(kind).length >= shiftSlots(kind).length
        ? undefined
        : shifts[kind].price;
    return grillCosts[kind][this.player()?.[kind] ?? 0];
  }
  async buy(kind: GrillUpgrade | Shift) {
    if (this.busy() || this.balance() < (this.cost(kind) ?? Infinity)) return;
    this.busy.set(true);
    try {
      if (!(await this.save()) || !(await this.save())) return;
      const p = this.player()!;
      const data = await firstValueFrom(
        this.http.post<Player>('/api/player/upgrade', { kind, revision: p.revision }),
      );
      if (this.player()?.id === p.id) this.sync(data);
    } catch {
      await this.store.load().catch(() => {});
      this.error.set('failed');
    } finally {
      this.busy.set(false);
    }
  }
  readonly extra = signal(0);
  readonly cuts = computed(() => (this.player()?.cuts ?? 0) + this.extra() + this.pending());
  readonly skin = signal(0);
  readonly yaw = signal(0);
  readonly names = skins;
  readonly unlock = unlock;
  readonly lvl = computed(() => level(this.cuts()));
  readonly orders = new Orders();
  readonly sound = new SliceSound();
  readonly scenes = scenes;
  readonly unlocked = computed(() => spitScene(this.lvl()), { equal: (a, b) => a.tier === b.tier });
  private readonly sceneKey = computed(() => 'kb.scene.' + this.player()?.id);
  readonly preference = linkedSignal(() => {
    const key = this.sceneKey();
    try { return Number(localStorage.getItem(key) ?? -1); } catch { return -1; }
  });
  readonly selected = computed(() => {
    const tier = this.preference();
    return scenes[tier] && tier <= this.unlocked().tier ? tier : -1;
  });
  readonly scene = computed(() => {
    const pick = scenes[this.selected()];
    return pick ? spitScene(pick.level) : this.unlocked();
  });
  chooseScene(tier: number) {
    if (tier !== -1 && (!scenes[tier] || tier > this.unlocked().tier)) return;
    this.preference.set(tier);
    try { localStorage.setItem(this.sceneKey(), String(tier)); } catch {}
  }
  readonly target = computed(() => 10 * this.lvl() ** 2);
  readonly actors = computed(() => [
    { place: mascot(this.skin(), this.cuts()), x: 0, y: 0, size: 0 },
  ]);
  private readonly graphics = inject(Graphics);
  private canvas = viewChild<ElementRef<HTMLCanvasElement>>('grill');
  private grill?: ReturnType<typeof roast>;
  readonly fast = signal(false);
  private repeat?: ReturnType<typeof setTimeout>;
  private cooldown?: ReturnType<typeof setTimeout>;
  private last = -2000;
  private lastServed = -1000;
  private prev: { x: number; y: number } | null = null;
  private reset?: ReturnType<typeof setTimeout>;
  private saveTask?: Promise<boolean>;
  private life = inject(DestroyRef);
  private roundReady = false;
  private get key() {
    return 'kb.round.' + this.player()?.id;
  }
  readonly active=input(true);
  readonly shortcut=input<{id:'cook'|'hero'|'book'|'race'|'friends'}|null>(null);
  constructor() {
    effect(()=>{
      const target=this.shortcut()?.id;
      if(!target)return;
      untracked(()=>{
        if(target==='friends'||target==='race')this.league.set(target==='friends'?'friends':'global');
        const tab=target==='friends'?'race':target;
        // A cached player may still belong to the previous game session.
        // Do not save until /player/start has restored the current skin and revision.
        if(this.roundReady) this.change(tab);
        else this.tab.set(tab);
      });
    });
    effect(() => {
      const p = this.player();
      if (p) untracked(() => this.orders.start(p.id));
    });
    void inject(ConfigStore)
      .load()
      .catch(() => this.error.set('failed'));
    effect(clean => {
      if (!this.grilled() || !this.active()) return;
      const stop = this.graphics.watchFrames();
      if (stop) clean(stop);
    });
    effect((clean) => {
      const canvas = this.canvas();
      if (!canvas) return;
      let disposed = false;
      clean(() => {
        disposed = true;
        this.grill?.dispose();
        this.grill = undefined;
      });
      this.grilled.set(false);
      void import('./grill')
        .then((m) => {
          if (disposed || canvas !== this.canvas() || this.life.destroyed) return;
          this.grill = m.roast(canvas.nativeElement, this.graphics, this.cuts() % 10);
          this.grilled.set(true);
        })
        .catch(() => this.grilled.set(false));
    });
    effect((clean) => {
      this.tab();
      clean(() => this.ready.set(false));
    });
    effect(() => {
      if (!this.auth.loaded()) return;
      this.auth.me();
      untracked(() => void this.init());
    });
    // A guest can also join in the adjacent friends panel.
    effect(() => {
      if (
        this.player()?.guest &&
        !this.loading() &&
        !this.busy() &&
        !this.roundReady &&
        !this.error()
      ) {
        untracked(() => void this.begin().catch(() => this.error.set('failed')));
      }
    });
    const flushGame = async () => (await this.save()) && (await this.save());
    this.store.flushGame = flushGame;
    effect(() => {
      if (this.grilled())
        this.grill?.illuminate(this.neon(), this.aura() ?? '#ff642b', this.sauce(), this.fireScale(), this.scene());
    });
    let retryAt = 0;
    const tick = (resumed = false) => {
      if (document.hidden || !this.roundReady || this.busy()) return;
      const player = this.player();
      if (player) this.orders.start(player.id);
      const now = Math.floor((Date.now() + this.offset) / 1000);
      // A sleeping tab cannot know which seconds another device already collected.
      if (resumed || now - this.clock() > 2) {
        if (!resumed && Date.now() < retryAt) return;
        this.welcome.set(0);
        void this.save(true).then((ok) => {
          retryAt = ok ? 0 : Date.now() + 30000;
        });
        return;
      }
      const old = this.pending();
      this.clock.set(now);
      const gain = this.pending() - old;
      if (gain > 0 && this.tab() === 'cook') this.animate(gain, false, true);
    };
    let paused=false;
    const flush = () => {
      this.up();
      if (!this.active()) return;
      if (document.hidden) { this.sound.cancelWrap(); void this.save(); }
      else {
        tick(true);
        void this.scores();
      }
    };
    effect(()=>{
      if(this.grilled()) this.grill?.setActive(this.active());
    });
    effect(clean=>{
      if (!this.active()) {
        paused=true;
        untracked(()=>{
          this.up();
          this.sound.cancelWrap();
          if(this.extra()) void this.save();
        });
        return;
      }
      if(paused && !document.hidden) untracked(flush);
      paused=false;
      const passive=setInterval(tick,1000);
      const timer=setInterval(()=>{
        if (!document.hidden) {
          if (this.extra()) void this.save();
          void this.scores();
        }
      },30000);
      clean(()=>{clearInterval(timer);clearInterval(passive);});
    });
    document.addEventListener('visibilitychange', flush);
    this.life.onDestroy(() => {
      this.up();
      this.sound.dispose();
      if (this.store.flushGame === flushGame) this.store.flushGame = undefined;
      clearTimeout(this.reset);
      document.removeEventListener('visibilitychange', flush);
      void this.save();
      clearTimeout(this.cooldown);
    });
  }
  async init() {
    this.up();
    this.boards.set({});
    this.lastCheck = { global: 0, friends: 0 };
    this.last = -2000;
    this.streak.set(0);
    this.roundReady = false;
    this.loading.set(true);
    this.error.set('');
    try {
      await this.store.load();
      await this.begin();
    } catch {
      this.error.set('failed');
    } finally {
      this.loading.set(false);
    }
  }
  async join() {
    if (!this.valid() || this.busy()) return;
    this.busy.set(true);
    try {
      await this.store.guest(this.nick());
      await this.begin();
    } catch {
      this.error.set('failed');
    } finally {
      this.busy.set(false);
    }
  }
  async begin() {
    const p = this.player();
    if (!p) return;
    this.up();
    this.last = -2000;
    this.streak.set(0);
    this.error.set('');
    this.skin.set(p.skin);
    this.extra.set(0);
    this.taps = [];
    this.legacy = 0;
    const fresh = await firstValueFrom(
      this.http.post<Player & { earned: number }>('/api/player/start', {}),
    );
    if (fresh.id !== p.id || this.life.destroyed) return;
    this.sync(fresh);
    this.skin.set(fresh.skin);
    this.welcome.set(fresh.earned >= 10 ? fresh.earned : 0);
    this.roundReady = true;
    if (this.tab() === 'race') void this.scores();
    try {
      const draft = JSON.parse(localStorage.getItem(this.key) ?? 'null');
      if (
        draft?.revision === fresh.revision &&
        Number.isInteger(draft.delta) &&
        draft.delta > 0 &&
        draft.delta <= 3180 + batchTaps * this.strength() * comboSteps.length * 2
      ) {
        const taps: number[] = draft.taps ?? [];
        if (
          !Array.isArray(taps) ||
          taps.length > batchTaps ||
          taps.some((n, i) => !Number.isSafeInteger(n) || n < 1 || n > 2147483647 ||
            (n !== 1 && (i ? n !== taps[i-1]! + 1 : fresh.revision === 0)))
        )
          return;
        // Recover unsent taps saved before the multiplier cap was raised.
        const value = this.strength() * taps.reduce((sum, n) => sum + sliceUnits(n), 0);
        const original = draft.combo25 ? value : this.strength() * taps.reduce(
          (sum, n) => sum + Math.min(4, comboHeat(n)) * (n % 8 === 0 ? 2 : 1), 0);
        const legacy = draft.delta - original;
        if (legacy < 0 || legacy > 3180) return;
        this.taps = taps;
        this.legacy = legacy;
        this.extra.set(value + legacy);
        void this.save();
      }
    } catch {}
    this.stampPlace.set(null);
    this.note.set('');
    if(this.stamp>0 && Number.isSafeInteger(this.stamp)){
      try{
        const place=await firstValueFrom(this.api.place(this.stamp,1));
        if(place.status==='open') this.stampPlace.set(place);
        else this.note.set('closed');
      }catch{this.note.set('closed')}
    }
  }
  async collect(visit=false){
    const place=this.stampPlace(), id=this.player()?.id;
    if(!place || !id || this.busy())return;
    this.busy.set(true);
    this.note.set(visit?'locating':'');
    try{
      if(visit){
        const result=await locateOnce(place.lat,place.lng);
        if(result!=='ok'){this.note.set(result);return}
      }
      if(this.life.destroyed || id!==this.player()?.id || !(await this.save()) || id!==this.player()?.id || this.life.destroyed)return;
      const before=this.buddies();
      await this.store.stamp(place.id,visit);
      const unlocked=this.buddies().some((b,i)=>b.open&&!before[i]?.open);
      this.note.set(unlocked?'unlocked':'saved');
      this.error.set('');
    }catch{this.note.set('retry')}
    finally{this.busy.set(false)}
  }
  change(tab: string) {
    this.up();
    this.sparks.set([]);
    this.flash.set(0);
    this.served.set(0);
    this.sound.cancelWrap();
    this.tab.set(tab);
    void this.scores();
    void this.save();
  }
  down(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0) return;
    this.up();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    this.prev = { x: e.clientX, y: e.clientY };
    this.slice();
    const repeat = () => {
      if (!this.prev || document.hidden || this.tab() !== 'cook' || this.ui.loginOpen()) return this.up();
      this.slice(true);
      this.repeat = setTimeout(repeat, 150);
    };
    this.repeat = setTimeout(repeat, 350);
  }
  move(e: PointerEvent) {
    if (!this.prev || !e.isPrimary) return;
    if (!e.buttons) return this.up();
    if (Math.hypot(e.clientX - this.prev.x, e.clientY - this.prev.y) > 48) {
      this.prev = { x: e.clientX, y: e.clientY };
      this.slice(true);
    }
  }
  up() {
    clearTimeout(this.repeat);
    this.prev = null;
  }
  slice(continuous = false) {
    const now = performance.now();
    if (!this.roundReady || this.busy() || this.ui.loginOpen()) return;
    if (now - this.last < 125) {
      if (!continuous) this.fast.set(true);
      return;
    }
    if (this.taps.length >= batchTaps) {
      if (!this.error()) this.error.set('offline');
      return;
    }
    const streak = now - this.last < 1250 ? this.streak() + 1 : 1;
    this.streak.set(streak);
    this.last = now;
    this.taps.push(streak);
    if (streak === 1) launch.record('play');
    this.orders.cut(this.player()!.id);
    this.sound.play(!!this.prev);
    this.sparks.update((pool) => [...pool.slice(-4), ++this.strike]);
    clearTimeout(this.reset);
    this.reset = setTimeout(() => {
      this.streak.set(0);
      this.fast.set(false);
    }, 1250);
    const n = this.strength() * sliceUnits(streak);
    const bonus = streak % 8 === 0;
    this.extra.update((x) => x + n);
    this.animate(n, bonus);
    this.persist();
    if (this.taps.length >= batchTaps / 2 && !this.error()) void this.save();
  }
  private animate(n: number, bonus = false, passive = false) {
    const count = Math.floor(this.cuts() / 10) - Math.floor((this.cuts() - n) / 10);
    const now = performance.now();
    // Let a wrap finish folding even with a full crew and rapid taps.
    if (count > 0 && now - this.lastServed >= 900) {
      const serve = () => {
        this.lastServed = performance.now();
        this.served.update(x => x + 1);
      };
      if (!passive) this.sound.wrap(serve);
      else if (now - this.last > 1250) serve();
    }
    this.grill?.cut(this.cuts() % 10);
    if (passive && now - this.last < 900) return;
    this.passiveHit.set(passive);
    this.portions.set(count);
    this.critical.set(bonus);
    this.earned.set(n);
    this.flash.update((x) => x + 1);
  }
  private persist() {
    try {
      localStorage.setItem(
        this.key,
        JSON.stringify({ revision: this.player()?.revision, delta: this.extra(), taps: this.taps, combo25: true }),
      );
    } catch {}
  }
  retry() {
    if (this.error() === 'conflict') this.error.set('');
    else if (this.error() === 'offline') void this.save();
    else void this.init();
  }
  save(resumed = false): Promise<boolean> {
    if (this.cooldown) return Promise.resolve(false);
    if (this.saveTask) return this.saveTask;
    const p = this.player();
    if (!p) return Promise.resolve(true);
    if (!this.extra() && this.skin() === p.skin) {
      if (!resumed && !this.pending()) return Promise.resolve(true);
      // Passive settlement leaves the revision used by active taps untouched.
      this.saveTask = firstValueFrom(
        this.http.post<Player & { earned: number }>('/api/player/start', {}),
      )
        .then((fresh) => {
          if (fresh.id !== p.id || this.player() !== p || this.life.destroyed) return false;
          if (this.extra() || this.skin() !== p.skin) return true;
          this.sync(fresh);
          this.skin.set(fresh.skin);
          if (resumed) this.welcome.set(fresh.earned >= 60 ? fresh.earned : 0);
          this.error.set('');
          return true;
        })
        .catch(() => {
          this.error.set('offline');
          return false;
        })
        .finally(() => (this.saveTask = undefined));
      return this.saveTask;
    }
    this.saveTask = this.writeBatch(p, true).finally(() => (this.saveTask = undefined));
    return this.saveTask;
  }
  private async writeBatch(p: Player, canRetry: boolean): Promise<boolean> {
    // Old drafts can contain legacy points as well as taps. Never send more
    // than one full server bucket, even after a long offline period.
    const unit = 1 + (p.power ?? 0);
    const delta = Math.min(this.legacy, batchTaps * unit);
    const taps = this.taps.slice(0, batchTaps - Math.ceil(delta / unit));
    const skin = this.skin();
    const total = delta + this.strength() * taps.reduce((sum,n) => sum + sliceUnits(n), 0);
    try {
      const data = await firstValueFrom(
        this.http.put<Player>('/api/player', { revision: p.revision, delta, skin, taps }, {headers:{'X-KB-Compact':'1'}}),
      );
      if (this.player()?.id !== p.id || data.id !== p.id) return false;
      this.sync({...data,items:data.items??this.player()!.items});
      this.taps.splice(0, taps.length);
      this.legacy -= delta;
      this.extra.update(v => Math.max(0, v - total));
      this.persist();
      this.error.set('');
      return true;
    } catch (e) {
      if (this.player()?.id !== p.id) return false;
      if (!(e instanceof HttpErrorResponse) || e.status !== 409) {
        this.error.set('offline');
        return false;
      }
      const info = e.error?.error;
      if (info?.reason === 'rate') {
        this.error.set('cooldown');
        if (!this.life.destroyed) {
          this.cooldown = setTimeout(() => {
            this.cooldown = undefined;
            if (this.player()?.id === p.id) void this.save();
          }, 1000 * Math.min(60, Math.max(1, Number(info.retryAfter) || 1)));
        }
        return false;
      }
      let fresh: Player | null;
      try {
        fresh = await firstValueFrom(this.http.get<Player | null>('/api/player', { cache: 'no-store' }));
      } catch {
        this.error.set('offline');
        return false;
      }
      if (!fresh || fresh.id !== p.id || this.player()?.id !== p.id) {
        this.error.set('failed');
        return false;
      }
      this.sync(fresh);
      // A new revision may already contain the attempted batch. Never replay
      // it, but keep every input that arrived after this request started.
      const changed = fresh.revision !== p.revision;
      if (changed) {
        this.taps.splice(0, taps.length);
        this.legacy -= delta;
      }
      this.skin.set(fresh.skin);
      this.streak.set(0);
      this.last = -2000;
      if (this.taps.length) this.taps[0] = 1;
      for (let i = 1; i < this.taps.length; i++) {
        if (this.taps[i] !== 1) this.taps[i] = this.taps[i - 1]! + 1;
      }
      this.extra.set(this.legacy + this.strength() * this.taps.reduce((sum,n) => sum + sliceUnits(n), 0));
      this.persist();
      if (this.extra() && canRetry && !this.life.destroyed) return this.writeBatch(fresh, false);
      this.error.set('conflict');
      return false;
    }
  }
  async choose(i: number) {
    if (this.busy() || this.cuts() < unlock[i]!) return;
    this.busy.set(true);
    this.skin.set(i);
    if (await this.save()) await this.save();
    this.busy.set(false);
  }
  async login() {
    this.busy.set(true);
    if ((await this.save()) && (await this.save())) this.ui.loginOpen.set(true);
    this.busy.set(false);
  }
}
