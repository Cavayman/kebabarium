import {
  Component,
  ChangeDetectionStrategy,
  DestroyRef,
  computed,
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
import { Ninja } from '../ninja/ninja';
import { AuthStore } from '../auth/auth.store';
import { AuthUiStore } from '../auth/auth-ui.store';
import { ConfigStore } from '../core/config.store';
import { PlayerStore, level, mascot, skins, unlock, type Player } from './player';
import type { roast } from './grill';
import { ApiService } from '../core/api.service';
import { grillCosts, grillSpent, type GrillUpgrade, workers, shifts, type Shift, idleCap } from '@kebabarium/shared';

@Component({
  selector: 'kb-cut',
  imports: [RouterLink, StageComponent, Ninja, TranslocoDirective],
  templateUrl: './cut.page.html',
  styleUrl: './cut.page.scss',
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
  readonly city = this.route.queryParamMap.get('city') || 'lviv';
  readonly stamp = Number(this.route.queryParamMap.get('stamp'));
  readonly stampName = signal('');
  private api = inject(ApiService);
  readonly tab = signal(this.stamp ? 'book' : 'cook');
  readonly player = this.store.player;
  readonly nick = signal('');
  readonly valid = computed(() => /^[\p{L}\p{N}_.-]{2,24}$/u.test(this.nick().trim()));
  readonly busy = signal(false);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly ready = signal(false);
  readonly grilled = signal(false);
  readonly streak = signal(0);
  readonly upgrades = ['auto', 'power'] as const;
  readonly earned = signal(0);
  readonly flash = signal(0);
  readonly auto = computed(() => this.player()?.auto ?? 0);
  readonly power = computed(() => this.player()?.power ?? 0);
  readonly workers = workers;
  readonly shifts = shifts;
  readonly slots = [0, 1, 2, 3, 4];
  readonly staffIcons = { rookie: '🐣', regular: '🧑‍🍳', ace: '🥷' };
  readonly welcome = signal(0);
  readonly clock = signal(0);
  private offset = 0;
  readonly top = signal<{ cuts: number; skin: number }[]>([]);
  readonly scoreError = signal(false);
  readonly refreshed = signal(0);
  readonly snapshotTime = signal('');
  private checking = false;
  readonly position = computed(() => this.top().filter((row) => row.cuts > this.cuts()).length + 1);
  private async scores() {
    if (this.tab() !== 'race' || document.hidden || this.checking || Date.now() - this.refreshed() < 30000) return;
    this.checking = true;
    try {
      await this.save();
      if (document.hidden || this.tab() !== 'race') return;
      const data = await firstValueFrom(this.http.get<{ at: number; results: { cuts: number; skin: number }[] }>('/api/grill/top'));
      this.snapshotTime.set(new Date(data.at).toLocaleTimeString());
      this.top.set(data.results);
      this.scoreError.set(false);
    } catch {
      this.scoreError.set(true);
    } finally {
      this.refreshed.set(Date.now());
      this.checking = false;
    }
  }
  private sync(data: Player) {
    this.offset = (data.serverTime ?? 0) * 1000 - Date.now();
    this.clock.set(data.serverTime ?? 0);
    this.player.set(data);
  }
  remaining(k: Shift) {
    return Math.max(0, (this.player()?.[k] ?? 0) - this.clock());
  }
  duration(n: number) {
    return [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60].map((x) => String(x).padStart(2, '0')).join(':');
  }
  readonly rate = computed(() => workers.reduce((r, k) => r + (this.remaining(k) ? shifts[k].rate : 0), this.auto()));
  readonly pending = computed(() => {
    const p = this.player(),
      now = this.clock();
    if (!p?.paidAt) return 0;
    const from = p.paidAt,
      until = Math.min(now, from + idleCap);
    return workers.reduce(
      (sum, k) => sum + Math.max(0, Math.min(p[k] ?? 0, until) - from) * shifts[k].rate,
      Math.max(0, until - from) * this.auto(),
    );
  });
  readonly balance = computed(() => this.cuts() - (this.player()?.wages ?? 0) - grillSpent(this.auto(), this.power()));
  cost(kind: GrillUpgrade | Shift) {
    if (kind !== 'auto' && kind !== 'power') return this.remaining(kind) ? undefined : shifts[kind].price;
    return grillCosts[kind][this.player()?.[kind] ?? 0];
  }
  async buy(kind: GrillUpgrade | Shift) {
    if (this.busy() || this.balance() < (this.cost(kind) ?? Infinity)) return;
    this.busy.set(true);
    try {
      if (!(await this.save()) || !(await this.save())) return;
      const p = this.player()!;
      const data = await firstValueFrom(this.http.post<Player>('/api/player/upgrade', { kind, revision: p.revision }));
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
  readonly target = computed(() => 10 * this.lvl() ** 2);
  readonly actors = computed(() => [{ place: mascot(this.skin(), this.cuts()), x: 0, y: 0, size: 0 }]);
  private canvas = viewChild<ElementRef<HTMLCanvasElement>>('grill');
  private grill?: ReturnType<typeof roast>;
  private last = -2000;
  private prev: { x: number; y: number } | null = null;
  private reset?: ReturnType<typeof setTimeout>;
  private saveTask?: Promise<boolean>;
  private life = inject(DestroyRef);
  private roundReady = false;
  private get key() {
    return 'kb.round.' + this.player()?.id;
  }
  constructor() {
    void inject(ConfigStore)
      .load()
      .catch(() => this.error.set('failed'));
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
          this.grill = m.roast(canvas.nativeElement, this.cuts() % 10);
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
    const tick = () => {
      if (document.hidden || !this.roundReady || this.busy()) return;
      const old = this.pending();
      this.clock.set(Math.floor((Date.now() + this.offset) / 1000));
      const gain = this.pending() - old;
      if (gain > 0 && this.tab() === 'cook') this.animate(gain);
      if (gain >= 60) {
        this.welcome.set(gain);
        void this.save();
      }
    };
    const passive = setInterval(tick, 1000);
    const flush = () => {
      if (document.hidden) void this.save();
      else {
        tick();
        void this.scores();
      }
    };
    const timer = setInterval(() => {
      if (!document.hidden) {
        if (this.extra()) void this.save();
        void this.scores();
      }
    }, 30000);
    document.addEventListener('visibilitychange', flush);
    this.life.onDestroy(() => {
      clearInterval(timer);
      clearInterval(passive);
      clearTimeout(this.reset);
      document.removeEventListener('visibilitychange', flush);
      void this.save();
    });
  }
  async init() {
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
    this.error.set('');
    this.skin.set(p.skin);
    this.extra.set(0);
    const fresh = await firstValueFrom(this.http.post<Player & { earned: number }>('/api/player/start', {}));
    if (fresh.id !== p.id || this.life.destroyed) return;
    this.sync(fresh);
    this.skin.set(fresh.skin);
    this.welcome.set(fresh.earned >= 10 ? fresh.earned : 0);
    this.roundReady = true;
    try {
      const draft = JSON.parse(localStorage.getItem(this.key) ?? 'null');
      if (
        draft?.revision === fresh.revision &&
        Number.isInteger(draft.delta) &&
        draft.delta > 0 &&
        draft.delta <= 3180
      ) {
        this.extra.set(draft.delta);
        void this.save();
      }
    } catch {}
    this.stampName.set('');
    if (this.stamp > 0 && Number.isSafeInteger(this.stamp) && !p.items.some((i) => i.id === this.stamp)) {
      const place = await firstValueFrom(this.api.place(this.stamp, 1));
      if (place.status === 'open') this.stampName.set(place.name);
    }
  }
  async collect() {
    if (!this.stampName() || this.busy()) return;
    this.busy.set(true);
    try {
      if (await this.save()) {
        await this.store.stamp(this.stamp);
        this.stampName.set('');
        this.error.set('');
      }
    } catch {
      this.error.set('failed');
    } finally {
      this.busy.set(false);
    }
  }
  change(tab: string) {
    this.tab.set(tab);
    void this.scores();
    void this.save();
  }
  down(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    this.prev = { x: e.clientX, y: e.clientY };
    this.slice();
  }
  move(e: PointerEvent) {
    if (!this.prev || !e.buttons || !e.isPrimary) return;
    if (Math.hypot(e.clientX - this.prev.x, e.clientY - this.prev.y) > 48) {
      this.prev = { x: e.clientX, y: e.clientY };
      this.slice();
    }
  }
  up() {
    this.prev = null;
  }
  slice() {
    const now = performance.now();
    if (!this.roundReady || this.busy() || now - this.last < 130 || this.ui.loginOpen()) return;
    this.streak.set(now - this.last < 750 ? this.streak() + 1 : 1);
    this.last = now;
    this.award(1 + this.power());
    clearTimeout(this.reset);
    this.reset = setTimeout(() => this.streak.set(0), 760);
  }
  private award(n: number) {
    const limit = 60 * 8 * (1 + this.power());
    if (this.extra() + n > limit) return;
    this.extra.update((x) => x + n);
    this.animate(n);
    this.persist();
    if (this.extra() >= limit / 2 && !this.error()) void this.save();
  }
  private animate(n: number) {
    this.grill?.cut(this.cuts() % 10);
    this.earned.set(n);
    this.flash.update((x) => x + 1);
  }
  private persist() {
    try {
      localStorage.setItem(this.key, JSON.stringify({ revision: this.player()?.revision, delta: this.extra() }));
    } catch {}
  }
  save(): Promise<boolean> {
    if (this.saveTask) return this.saveTask;
    const p = this.player();
    if (!p || (!this.pending() && !this.extra() && this.skin() === p.skin)) return Promise.resolve(true);
    const delta = this.extra(),
      skin = this.skin();
    this.saveTask = firstValueFrom(this.http.put<Player>('/api/player', { revision: p.revision, delta, skin }))
      .then((data) => {
        if (p.id === this.player()?.id) {
          this.sync(data);
          this.extra.update((v) => Math.max(0, v - delta));
          this.persist();
          this.error.set('');
        }
        return true;
      })
      .catch(async (e) => {
        this.error.set('offline');
        if (e instanceof HttpErrorResponse && e.status === 409) {
          await this.store.load().catch(() => {});
          if (this.player()?.revision !== p.revision) {
            this.extra.set(0);
            this.skin.set(this.player()?.skin ?? 0);
            this.error.set('conflict');
          }
        }
        return false;
      })
      .finally(() => (this.saveTask = undefined));
    return this.saveTask;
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
