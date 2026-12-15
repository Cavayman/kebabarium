import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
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
import { ConfigStore } from '../core/config.store';
import { ApiService } from '../core/api.service';
import { IconComponent, LogoMarkComponent } from '../ui/icon.component';
import { Ninja } from '../ninja/ninja';

interface Group {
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
  invite: string | null;
  members: { id: number; name: string }[];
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
  imports: [RouterLink, TranslocoDirective, IconComponent, LogoMarkComponent, Ninja],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './groups.page.html',
  styleUrl: './groups.page.scss',
})
export class GroupsPage {
  readonly auth = inject(AuthStore);
  readonly ui = inject(AuthUiStore);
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
  readonly city = signal(this.route.queryParamMap.get('city') || 'lviv');
  readonly groups = signal<Group[]>([]);
  readonly current = signal<Group | null>(null);
  readonly board = signal<Board | null>(null);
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
  readonly invite = signal(this.route.fragment ?? '');
  readonly title = signal('');
  readonly busy = signal(false);
  readonly notice = signal('');
  readonly error = signal('');
  readonly link = computed(() => location.origin + '/groups#' + (this.board()?.invite ?? ''));
  private pending = Number(this.route.queryParamMap.get('place'));
  private get base() {
    return this.admin ? '/api/admin/groups' : '/api/groups';
  }
  private get url() {
    return this.base + '/' + this.current()!.id;
  }

  constructor() {
    effect(() => {
      const me = this.auth.me();
      if (me)
        untracked(
          () =>
            void this.run(async () => {
              await this.cfg.load();
              if (!this.admin) {
                const city = this.cfg.cities().find((c) => c.slug === this.city()) ?? this.cfg.cities()[0];
                if (city) await this.catalog(city.slug);
              }
              await this.load();
            }),
        );
      else {
        this.groups.set([]);
        this.decision.set(null);
        this.board.set(null);
        this.current.set(null);
      }
    });
    void this.cfg.load().catch(() => this.error.set('failed'));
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
      this.error.set(status === 404 ? 'unavailable' : status === 403 ? 'denied' : status === 429 ? 'limit' : 'failed');
    } finally {
      this.busy.set(false);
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
    const groups = await firstValueFrom(this.http.get<Group[]>(this.base));
    this.groups.set(groups);
    if (this.admin) return;
    const group = groups.find((g) => g.id === id) ?? groups.find((g) => !g.locked) ?? groups[0];
    if (group) await this.open(group);
    else {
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
    this.board.set(null);
    this.current.set(group);
    this.reset();
    this.ranked.set(false);
    if (group.locked) return;
    await this.read();
    const p = this.places().find((p) => p.id === this.pending);
    if (p) this.pick(p);
  }
  private async read() {
    this.board.set(await firstValueFrom(this.http.get<Board>(this.url)));
  }
  create(join = false) {
    void this.run(async () => {
      const data = join ? { invite: this.invite().trim().split('#').pop() } : { name: this.title().trim() };
      const { id } = await firstValueFrom(this.http.post<{ id: string }>(this.base + (join ? '/join' : ''), data));
      this.title.set('');
      this.invite.set('');
      if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
      await this.load(id);
    });
  }
  pick(p: PlaceSummary) {
    this.edit({ placeId: p.id, city: this.city(), name: p.name, address: p.address });
  }
  edit(p: Spot) {
    const mine = this.board()?.posts.find((x) => x.placeId === p.placeId && x.userId === this.auth.me()?.id);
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
