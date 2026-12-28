import { FirstTip } from '../ui/first-tip';
import { launch } from '../core/launch';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  inject,
  signal,
  untracked,
  ViewChild,
  ElementRef,
} from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import type { PlaceSummary } from '@kebabarium/shared';
import { AuthStore } from '../auth/auth.store';
import { AuthUiStore } from '../auth/auth-ui.store';
import {LangService} from '../core/i18n';
import { localizedCity,ConfigStore } from '../core/config.store';
import { ApiService } from '../core/api.service';
import { IconComponent } from '../ui/icon.component';
import { Ninja } from '../ninja/ninja';
import { LauncherActivity } from '../nav/launcher-activity';
import { PlayerStore } from './player';
import { RoomPanel } from './room';
import { DatePipe } from '@angular/common';
import { NumPipe } from '../ui/num.pipe';

interface Group {
  slug?: string;
  id: string;
  name: string;
  ownerId: number;
  members: number;
  locked: number;
}
type Action = 'rotate' | 'rename' | 'remove' | 'leave' | 'delete' | 'lock';
interface Spot {
  placeId: number;
  city: string;
  name: string;
  address: string | null;
}
export interface Post extends Spot {
  id: number;
  userId: number;
  note: string;
  stars: number | null;
  updatedAt: string;
}
interface Board {
  photo?: string | null;
  next?: { title: string; starts: number; name: string } | null;
  invite: string | null;
  members: { id: number; name: string; cuts: number; skin: number; guest: number }[];
  posts: Post[];
}

export function groupSpots(posts: Post[], ranked: boolean) {
  const spots = new Map<number, Post[]>();
  for (const post of posts) {
    const list = spots.get(post.placeId) ?? [];
    list.push(post);
    spots.set(post.placeId, list);
  }
  const cards = Array.from(spots.values(), (entries) => {
    const place = entries[0]!;
    const votes = entries.flatMap((p) => (p.stars === null ? [] : [p.stars]));
    const score = votes.length ? votes.reduce((a, b) => a + b, 0) / votes.length : null;
    const actor = { id: place.placeId, name: place.name, score, status: 'open' } as PlaceSummary;
    return { place, entries, score, count: votes.length, actor };
  });
  return ranked
    ? cards
        .filter((c) => c.count)
        .sort((a, b) => b.score! - a.score! || b.count - a.count || a.place.placeId - b.place.placeId)
    : cards;
}

@Component({
  selector: 'kb-groups',
  imports: [NumPipe, FirstTip, RouterLink, TranslocoDirective, IconComponent, Ninja, RoomPanel, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './groups.page.html',
  styleUrl: './groups.page.scss',
})
export class GroupsPage {
  readonly activity=inject(LauncherActivity);
  readonly auth = inject(AuthStore);
  readonly ui = inject(AuthUiStore);
  readonly language=inject(LangService);
  readonly labelCity=localizedCity;
  readonly cfg = inject(ConfigStore);
  private readonly api = inject(ApiService);
  private readonly http = inject(HttpClient);
  readonly decision = signal<{ action: Action; group: Group; target?: number } | null>(null);
  readonly newName = signal('');
  @ViewChild('modal') set modal(ref: ElementRef<HTMLDialogElement> | undefined) {
    const dialog = ref?.nativeElement;
    if (!dialog) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.open = true;
  }
  private readonly route = inject(ActivatedRoute).snapshot;
  readonly admin = this.route.data['moderate'] === true;
  readonly players = inject(PlayerStore);
  readonly me = computed(
    () => this.auth.me() ?? (this.admin || !this.players.player()?.guest ? null : this.players.player()),
  );
  readonly nick = signal('');
  readonly slug = signal('');
  readonly roomMode = signal<'board' | 'plans' | 'debts' | 'party' | 'talk'>('board');
  readonly listOnly = signal(false);
  readonly info = signal(false);
  readonly tabs = ['talk', 'board', 'plans', 'debts', 'party'] as const;
  readonly nickValid = computed(() => /^[\p{L}\p{N}_.-]{2,24}$/u.test(this.nick().trim()));
  readonly slugValid = computed(() => !this.slug() || /^[a-z0-9][a-z0-9-]{2,31}$/.test(this.slug()));
  async enter() {
    if (!this.nickValid() || this.busy() || this.entering()) return;
    this.entering.set(true);
    this.joinOnEntry = !!this.invite();
    try {
      await this.players.guest(this.nick());
    } catch {
      this.joinOnEntry = false;
      this.error.set('failed');
    } finally {
      this.entering.set(false);
    }
  }
  readonly entering = signal(false);
  private joinOnEntry = false;
  readonly city = signal(this.route.paramMap?.get('city') || this.route.queryParamMap.get('city') || 'lviv');
  readonly groups = signal<Group[]>([]);
  readonly current = signal<Group | null>(null);
  readonly board = signal<Board | null>(null);
  setNext(id: string, next: Board['next']) {
    if (this.current()?.id === id) this.board.update((b) => (b ? { ...b, next } : null));
  }
  readonly totalCuts = computed(() => this.board()?.members.reduce((n, m) => n + (m.cuts || 0), 0) ?? 0);
  readonly wraps = computed(() => Math.floor(this.totalCuts() / 10));
  readonly goal = computed(() => 10 * (1 + Math.floor(this.wraps() / 10)));
  async changePhoto(input?: HTMLInputElement) {
    const file = input?.files?.[0];
    if (input) input.value = '';
    if (input && !file) return;
    await this.run(async () => {
      let photo: string | null = null;
      if (file) {
        try {
          if (file.size > 12 * 1024 * 1024 || !/^image\/(png|jpeg|webp)$/.test(file.type)) throw Error();
          const img = await createImageBitmap(file);
          try {
            const size = Math.min(img.width, img.height);
            const canvas = document.createElement('canvas');
            for (const side of [160, 128, 96, 72]) {
              canvas.width = canvas.height = side;
              canvas
                .getContext('2d')!
                .drawImage(img, (img.width - size) / 2, (img.height - size) / 2, size, size, 0, 0, side, side);
              photo = canvas.toDataURL('image/jpeg', side > 100 ? 0.76 : 0.62);
              if (photo.length <= 7900) break;
            }
            if (!photo || photo.length > 7900) throw Error();
          } finally {
            img.close();
          }
        } catch {
          this.error.set('photoError');
          return;
        }
      }
      await firstValueFrom(this.http.patch(this.url, { photo }));
      this.board.update((b) => (b ? { ...b, photo } : null));
    });
  }
  readonly ranked = signal(false);
  readonly cards = computed(() => groupSpots(this.board()?.posts ?? [], this.ranked()));
  readonly query = signal('');
  readonly places = signal<PlaceSummary[]>([]);
  readonly results = computed(() => {
    const q = this.query().trim().toLowerCase();
    return q
      ? this.places()
          .filter((p) => (p.name + ' ' + (p.address ?? '')).toLowerCase().includes(q))
          .slice(0, 7)
      : [];
  });
  readonly spot = signal<Spot | null>(null);
  readonly stars = signal<number | null>(null);
  readonly note = signal('');
  readonly invite = signal(this.route.paramMap?.get('city') ? '' : this.route.fragment ?? '');
  readonly title = signal('');
  readonly busy = signal(false);
  readonly notice = signal('');
  readonly error = signal('');
  readonly link = computed(
    () =>
      location.origin +
      (this.current()?.slug ? '/r/' + this.current()!.slug : '/groups') +
      '#' +
      (this.board()?.invite ?? ''),
  );
  private pending = Number(this.route.queryParamMap.get('place'));
  private get base() {
    return this.admin ? '/api/admin/groups' : '/api/groups';
  }
  private get url() {
    return this.base + '/' + this.current()!.id;
  }

  private reloadAfterWork = false;
  async login() {
    if (!this.players.flushGame || await this.players.flushGame()) this.ui.loginOpen.set(true);
    else this.error.set('offline');
  }
  readonly active=input(true);
  readonly shortcut=input<{id:'board'|'plans'|'debts'|'talk'}|null>(null);
  private pendingMode: ReturnType<typeof this.roomMode>|undefined;
  constructor() {
    effect(()=>{
      const target=this.shortcut()?.id;
      if(!target)return;
      untracked(()=>{
        this.info.set(false);
        this.listOnly.set(target==='talk' && this.groups().length>1);
        this.pendingMode=this.current()?undefined:target;
        this.roomMode.set(target);
      });
    });
    if (!this.admin && !this.auth.me() && !this.players.player()?.guest) {
      void this.players.load().catch(() => this.error.set('failed'));
    }
    const identity = computed(() => this.me()?.id);
    effect(() => {
      const me = identity();
      if (untracked(() => this.auth.me() && this.players.player()?.guest)) this.players.player.set(null);
      if (me && untracked(this.busy)) {
        this.reloadAfterWork = true;
        this.board.set(null);
        this.groups.set([]);
        return;
      }
      if (me)
        untracked(
          () =>
            void this.run(async () => {
              if (!this.admin) void this.loadCatalog();
              const activeId = this.current()?.id ?? this.route.queryParamMap.get('room') ?? undefined;
              if (this.joinOnEntry && this.invite()) {
                this.joinOnEntry = false;
                await this.submitGroup(true);
              } else await this.load(activeId);
            }),
        );
      else {
        this.groups.set([]);
        this.decision.set(null);
        this.board.set(null);
        this.current.set(null);
      }
    });
  }

  private async loadCatalog() {
    try {
      await this.cfg.load();
      const city = this.cfg.cities().find((c) => c.slug === this.city()) ?? this.cfg.cities()[0];
      if (city) await this.catalog(city.slug);
      const place = this.places().find((p) => p.id === this.pending);
      if (place && this.board() && !this.spot()) this.pick(place);
    } catch {
      this.error.set('catalogError');
    }
  }

  private async run(work: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      await work();
    } catch (e) {
      const status = e instanceof HttpErrorResponse ? e.status : 0;
      if (status === 401 || status === 403 || status === 404) this.board.set(null);
      this.error.set(
        status === 409
          ? 'slugTaken'
          : status === 404
            ? 'unavailable'
            : status === 403
              ? 'denied'
              : status === 429
                ? 'limit'
                : 'failed',
      );
    } finally {
      this.busy.set(false);
      if (this.reloadAfterWork) {
        this.reloadAfterWork = false;
        if (this.me()) this.refresh();
      }
    }
  }
  private async catalog(city: string) {
    this.city.set(city);
    this.places.set([]);
    this.query.set('');
    this.places.set(await firstValueFrom(this.api.places(city)));
  }
  changeCity(city: string) {
    void this.run(() => this.catalog(city));
  }
  private async load(id?: string) {
    const user = this.me()?.id;
    const groups = await firstValueFrom(this.http.get<Group[]>(this.base));
    if (!user || user !== this.me()?.id) return;
    this.groups.set(groups);
    if (this.admin) return;
    let recent: string | null = null;
    try {
      recent = localStorage.getItem('kb.room.' + user);
    } catch {}
    const slug = this.route.paramMap.get('slug');
    const group =
      groups.find((g) => g.id === id) ??
      groups.find((g) => slug && g.slug === slug) ??
      groups.find((g) => g.id === recent && !g.locked) ??
      groups.find((g) => !g.locked) ??
      groups[0];
    if (group) {
      await this.open(group);
      if (this.invite() && !id) this.listOnly.set(true);
    } else {
      this.current.set(null);
      this.board.set(null);
    }
  }
  refresh() {
    void this.run(async () => {
      const current = this.current(),
        ranked = this.ranked();
      const draft = this.spot(),
        note = this.note(),
        stars = this.stars();
      await this.load(current?.id);
      if (current && current.id === this.current()?.id && this.board()) {
        this.ranked.set(ranked);
        if (draft) {
          this.spot.set(draft);
          this.note.set(note);
          this.stars.set(stars);
        }
      }
    });
  }
  select(group: Group) {
    void this.run(() => this.open(group));
  }
  private async open(group: Group) {
    this.listOnly.set(this.pendingMode==='talk' && this.groups().length>1);
    this.info.set(false);
    if (this.current()?.id !== group.id) this.roomMode.set(this.pendingMode ?? (this.pending ? 'board' : 'talk'));
    this.pendingMode=undefined;
    this.board.set(null);
    this.current.set(group);
    this.reset();
    this.ranked.set(false);
    if (group.locked) return;
    await this.read();
    if (!this.board()) return;
    try {
      localStorage.setItem('kb.room.' + this.me()!.id, group.id);
    } catch {}
    const p = this.places().find((p) => p.id === this.pending);
    if (p) this.pick(p);
  }
  private async read() {
    const user = this.me()?.id;
    const room = this.current()?.id;
    const result = await firstValueFrom(this.http.get<Board>(this.url));
    if (user === this.me()?.id && room === this.current()?.id) this.board.set(result);
  }
  create(join = false) {
    void this.run(() => this.submitGroup(join));
  }
  private async submitGroup(join: boolean) {
    const raw = this.invite().trim();
    const alias = raw.includes('#')
      ? raw.split('#')[0]?.match(/\/r\/([a-z0-9-]+)$/)?.[1]
      : this.route.paramMap.get('slug');
    const data = join
      ? { invite: raw.split('#').pop(), ...(alias ? { slug: alias } : {}) }
      : { name: this.title().trim(), ...(this.slug() ? { slug: this.slug() } : {}) };
    const { id } = await firstValueFrom(this.http.post<{ id: string }>(this.base + (join ? '/join' : ''), data));
    launch.record(join?'join':'create');
    this.title.set('');
    this.slug.set('');
    this.invite.set('');
    if (location.hash && !this.route.paramMap?.get('city')) history.replaceState(history.state, '', '/groups' + location.search);
    await this.load(id);
  }
  pick(p: PlaceSummary) {
    this.edit({ placeId: p.id, city: this.city(), name: p.name, address: p.address });
  }
  edit(p: Spot) {
    const mine = this.board()?.posts.find((x) => x.placeId === p.placeId && x.userId === this.me()?.id);
    this.spot.set(p);
    this.note.set(mine?.note ?? '');
    this.stars.set(mine?.stars ?? null);
    this.query.set('');
    this.notice.set('');
    document.getElementById('compose')?.scrollIntoView?.({ block: 'start' });
  }
  reset() {
    this.query.set('');
    this.spot.set(null);
    this.stars.set(null);
    this.note.set('');
  }
  cancel() {
    this.pending = 0;
    this.reset();
  }
  publish() {
    const spot = this.spot();
    if (!spot) return;
    void this.run(async () => {
      await firstValueFrom(
        this.http.put(this.url + '/posts', { placeId: spot.placeId, note: this.note(), stars: this.stars() }),
      );
      this.cancel();
      this.ranked.set(false);
      await this.read();
      this.notice.set('saved');
    });
  }
  author(id: number) {
    return this.board()?.members.find((m) => m.id === id)?.name;
  }
  async copy() {
    try {
      await navigator.clipboard.writeText(this.link());
      this.notice.set('copied');
    } catch {
      this.notice.set('manual');
    }
  }
  manage(action: Action, target?: number, group = this.current()) {
    if (!group || this.busy()) return;
    this.newName.set(group.name);
    this.decision.set({ action, group, target });
  }
  applyDecision() {
    const decision = this.decision();
    if (!decision || this.busy()) return;
    const { action, group, target } = decision;
    const title = action === 'rename' ? this.newName().trim() : null;
    if (title !== null && title.length < 2) return;
    this.decision.set(null);
    void this.run(async () => {
      const path = this.base + '/' + group.id;
      if (action === 'delete') await firstValueFrom(this.http.delete(path + '/posts/' + target));
      else if (action === 'leave' || action === 'remove')
        await firstValueFrom(this.http.delete(path + '/members/' + target));
      else
        await firstValueFrom(
          this.http.patch(
            path,
            action === 'lock' ? { locked: !group.locked } : title ? { name: title } : { rotate: true },
          ),
        );
      await this.load(group.id);
    });
  }
}
