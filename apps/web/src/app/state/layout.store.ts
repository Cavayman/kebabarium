import { computed, Injectable, signal } from '@angular/core';

export type PanelId = 'lb' | 'feed' | 'near' | 'chat' | 'groups' | 'cut';
export interface Pos {
  x: number;
  y: number;
}
export interface Size {
  w: number;
  h: number;
}

const MOBILE_QUERY = '(max-width: 800px)';
const KEY = (id: string) => `kb.pos.${id}`;
const SIZE_KEY = (id: string) => `kb.size.${id}`;
const IDS = ['lb', 'feed', 'near', 'chat','groups','cut'];
const DOCKABLE: PanelId[] = ['lb', 'feed', 'chat'];
/** Compact desktop layout and fallback when storage is unavailable. */
const OPEN_AT_START: PanelId[] = ['lb', 'feed'];

/**
 * Window layout: desktop panels are draggable (positions remembered) and collapsible into pills;
 * on phones they start collapsed and open as bottom sheets one at a time (spec §5).
 */
@Injectable({ providedIn: 'root' })
export class LayoutStore {
  readonly mobile = signal(matchMedia(MOBILE_QUERY).matches);
  readonly front = signal<PanelId|null>(null);
  private readonly positions = signal<Record<string, Pos>>(this.load());
  private readonly sizes = signal<Record<string, Size>>(this.loadSizes());
  private initial():PanelId[]{
    if(this.mobile()) return [];
    try {
      if(matchMedia('(min-width: 1100px)').matches && localStorage.getItem('kb.chat.closed')!=='1') return ['chat','feed'];
    }catch{}
    return OPEN_AT_START;
  }
  private readonly openSet = signal<Set<PanelId>>(new Set(this.initial()));

  readonly hasCustomLayout = computed(() => Object.keys(this.positions()).length + Object.keys(this.sizes()).length > 0);
  readonly collapsedPills = computed(() => DOCKABLE.filter((id) => !this.openSet().has(id)));
  /** Phones: a bottom sheet is up (pills would sit on top of it). */
  readonly sheetOpen = computed(() => this.mobile() && this.openSet().size > 0);

  constructor() {
    const mq = matchMedia(MOBILE_QUERY);
    mq.addEventListener?.('change', (e) => {
      this.mobile.set(e.matches);
      this.openSet.set(new Set(this.initial()));
    });
  }

  private load(): Record<string, Pos> {
    const out: Record<string, Pos> = {};
    for (const id of IDS) {
      try {
        const v = JSON.parse(localStorage.getItem(KEY(id)) ?? 'null');
        if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) out[id] = { x: v.x, y: v.y };
      } catch {
        /* ignore corrupt values */
      }
    }
    return out;
  }

  private loadSizes(): Record<string, Size> {
    const out: Record<string, Size> = {};
    for (const id of IDS) {
      try {
        const v = JSON.parse(localStorage.getItem(SIZE_KEY(id)) ?? 'null');
        if (v && Number.isFinite(v.w) && Number.isFinite(v.h)) out[id] = { w: v.w, h: v.h };
      } catch {
        /* ignore corrupt values */
      }
    }
    return out;
  }

  /** Width/height the user dragged a desktop panel to; null on phones (bottom sheets) or when never resized. */
  size(id: PanelId): Size | null {
    return this.mobile() ? null : (this.sizes()[id] ?? null);
  }

  saveSize(id: PanelId, s: Size): void {
    localStorage.setItem(SIZE_KEY(id), JSON.stringify(s));
    this.sizes.update((all) => ({ ...all, [id]: s }));
  }

  position(id: PanelId): Pos | null {
    return this.mobile() ? null : (this.positions()[id] ?? null);
  }

  savePosition(id: PanelId, p: Pos): void {
    localStorage.setItem(KEY(id), JSON.stringify(p));
    this.positions.update((all) => ({ ...all, [id]: p }));
  }

  reset(): void {
    for (const id of IDS) {
      localStorage.removeItem(KEY(id));
      localStorage.removeItem(SIZE_KEY(id));
    }
    this.positions.set({});
    this.sizes.set({});
  }

  isOpen(id: PanelId): boolean {
    return this.openSet().has(id);
  }

  open(id: PanelId): void {
    if(id==='chat' && !this.mobile()) try{localStorage.removeItem('kb.chat.closed');}catch{}
    if(id==='lb' && this.isOpen('chat')) this.collapse('chat');
    if(id==='chat' && this.isOpen('lb')) this.collapse('lb');
    this.front.set(id);
    this.openSet.update((s) => (this.mobile() ? new Set([id]) : new Set([...s, id])));
  }

  collapse(id: PanelId): void {
    if(id==='chat' && !this.mobile()) try{localStorage.setItem('kb.chat.closed','1');}catch{}
    this.openSet.update((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });
  }

  /** Phones: tapping empty map closes every sheet. */
  closeSheets(): void {
    if (this.mobile()) this.openSet.set(new Set());
  }
}
