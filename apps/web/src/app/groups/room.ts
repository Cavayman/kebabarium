import { LauncherActivity } from '../nav/launcher-activity';
import { ChatPoll } from '../core/chat-poll';
import { Component, ChangeDetectionStrategy, computed, linkedSignal, signal, input, inject, effect, untracked } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import type { PlaceSummary } from '@kebabarium/shared';
import { level, mascot } from './player';
import { Ninja } from '../ninja/ninja';
import { output, viewChild, ElementRef } from '@angular/core';

interface Member {
  id: number;
  name: string;
  cuts: number;
  skin: number;
  guest: number;
}
interface Activity {
  chatVersion?: number;
  plans: {
    id: number;
    title: string;
    starts: number;
    host: number;
    name: string;
    address: string;
    participants: string | null;
  }[];
  debts: { id: number; label: string; debtor: number; payer: number; cents: number; state: string }[];
  messages: { id: number; message: string; author: number; created: number }[];
}
export function amount(text: string) {
  if (!/^\d{1,6}([.,]\d{1,2})?$/.test(text)) return 0;
  const cents = Math.round(Number(text.replace(',', '.')) * 100);
  return cents <= 10000000 ? cents : 0;
}
@Component({
  selector: 'kb-room',
  imports: [TranslocoDirective, DatePipe, Ninja, RouterLink],
  templateUrl: './room.html',
  styleUrls: ['./groups.page.scss', './room.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomPanel {
  readonly upcoming = output<Activity['plans'][number] | null>();
  readonly active = input(true);
  readonly mode = input.required<string>();
  readonly group = input.required<string>();
  readonly owner = input.required<number>();
  readonly me = input.required<number>();
  readonly members = input.required<Member[]>();
  readonly places = input.required<PlaceSummary[]>();
  readonly city = input.required<string>();
  readonly level = level;
  readonly mascot = mascot;
  readonly open = computed(() =>
    this.places()
      .filter((p) => p.status === 'open')
      .sort((a, b) => a.name.localeCompare(b.name)),
  );
  readonly data = signal<Activity | null>(null);
  /** An unsent message stays with its own group. */
  private readonly drafts = new Map<string, string>();
  readonly text = linkedSignal<string, string>({ source: () => this.group(), computation: (id, last) => {
    if (last) this.drafts.set(last.source, last.value);
    return this.drafts.get(id) ?? '';
  } });
  readonly title = signal('');
  readonly when = signal('');
  readonly place = signal(0);
  readonly bill = signal('');
  readonly total = signal('');
  readonly excluded = signal<number[]>([]);
  readonly selected = computed(() =>
    this.members()
      .filter((m) => !this.excluded().includes(m.id))
      .map((m) => m.id),
  );
  readonly portion = computed(() => Math.floor(amount(this.total()) / Math.max(1, this.selected().length)));
  readonly remainder = computed(() => amount(this.total()) - this.portion() * this.selected().length);
  readonly busy = signal(false);
  readonly error = signal(false);
  readonly saved = signal(false);
  /** 0 until a time that is still ahead is chosen. */
  readonly start = computed(() => { const at = Date.parse(this.when()); return at > Date.now() ? Math.floor(at / 1000) : 0; });
  private http = inject(HttpClient);
  readonly messages = computed(() => [...(this.data()?.messages ?? [])].reverse());
  readonly erase = signal(0);
  private stream = viewChild<ElementRef<HTMLElement>>('stream');
  private activity=inject(LauncherActivity);
  markRead(){
    const el=this.stream()?.nativeElement;
    if(!el || document.hidden || this.mode()!=='talk' || !el.clientHeight ||
      el.scrollHeight-el.scrollTop-el.clientHeight>4 || document.querySelector('dialog[open]'))return;
    const bounds=el.getBoundingClientRect();
    if(bounds.bottom<0 || bounds.top>window.innerHeight)return;
    const last=this.data()?.messages[0];
    if(last)this.activity.seen(this.me(),this.group(),last.id);
  }
  private seq = 0;
  private poll?: ChatPoll;
  private scrollToRecent(force = false) {
    const el = this.stream()?.nativeElement;
    if (el && (force || el.scrollHeight - el.scrollTop - el.clientHeight < 70))
      requestAnimationFrame(() => {
        if(el!==this.stream()?.nativeElement)return;
        el.scrollTop=el.scrollHeight;
        this.markRead();
      });
  }
  private nonce = '';
  private previous = '';
  private get path() {
    return '/api/groups/' + this.group() + '/activity';
  }
  constructor() {
    effect(clean=>{
      const el=this.stream()?.nativeElement;
      if(!el || typeof IntersectionObserver==='undefined')return;
      const observer=new IntersectionObserver(()=>this.markRead());
      observer.observe(el);
      clean(()=>observer.disconnect());
    });
    effect((clean) => {
      if (!this.active()) return;
      const mode = this.mode();
      this.group();
      // Linking a guest changes message ownership even when the room stays mounted.
      this.me();
      this.data.set(null);
      this.erase.set(0);
      if (mode === 'party') return;
      untracked(() => {
        if (mode !== 'talk') void this.load();
        else this.poll = new ChatPoll(done => {
          if (this.busy()) return done(true);
          void this.load(true).then(changed => done(!!changed));
        });
      });
      clean(() => {
        this.poll?.stop();
        this.poll = undefined;
        this.seq++;
      });
    });
  }
  async load(chatOnly = false) {
    const ticket = ++this.seq;
    try {
      if (chatOnly && this.data()) {
        const version = this.data()?.chatVersion ?? -1;
        const result = await firstValueFrom(this.http.get<Pick<Activity,'chatVersion'|'messages'> & {unchanged?:boolean}>(
          this.path + '?only=chat&version=' + version,
        ));
        if (ticket !== this.seq || result.unchanged) return false;
        this.scrollToRecent();
        this.data.update(data => data ? { ...data, messages:result.messages, chatVersion:result.chatVersion } : null);
        return true;
      }
      const result = await firstValueFrom(this.http.get<Activity>(this.path));
      if (ticket === this.seq) {
        this.scrollToRecent(true);
        this.data.set(result);
        this.error.set(false);
        this.upcoming.emit(result.plans.find((x) => x.starts * 1000 >= Date.now()) ?? null);
      }
      return ticket === this.seq;
    } catch {
      if (ticket === this.seq) {
        this.error.set(true);
        this.data.set(null);
      }
      return false;
    }
  }
  name(id: number) {
    return (this.members().find((m) => m.id === id)?.name ?? '') + ' #' + id;
  }
  going(list: string | null) {
    return list?.split(',').includes(String(this.me())) ?? false;
  }
  who(list: string | null) {
    return list
      ?.split(',')
      .map((x) => this.name(Number(x)))
      .join(', ');
  }
  money(c: number) {
    return (c / 100).toFixed(2) + ' ₴';
  }
  toggle(id: number) {
    this.excluded.update((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));
    this.saved.set(false);
  }
  split() {
    const draft = { action: 'split', members: this.selected(), label: this.bill().trim(), cents: amount(this.total()) };
    const key = JSON.stringify(draft);
    if (this.previous !== key) {
      this.previous = key;
      this.nonce = crypto.randomUUID();
    }
    void this.send({ ...draft, nonce: this.nonce });
  }
  async send(cmd: { action: string; [key: string]: unknown }) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(false);
    this.saved.set(false);
    const ticket = ++this.seq;
    try {
      await firstValueFrom(this.http.post(this.path, cmd));
      if (ticket !== this.seq) return;
      if (cmd.action === 'say' && this.text() === cmd['message']) this.text.set('');
      if (cmd.action === 'plan') {
        this.title.set('');
        this.when.set('');
      }
      if (cmd.action === 'split') {
        this.previous = '';
        this.total.set('');
        this.bill.set('');
        this.saved.set(true);
      }
      await this.load(cmd.action === 'say' || cmd.action === 'erase');
      this.poll?.active();
    } catch {
      if (ticket === this.seq) this.error.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
