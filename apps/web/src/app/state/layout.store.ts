import { Injectable, signal } from '@angular/core';

export type PanelId = 'list' | 'lb' | 'near' | 'groups' | 'chat' | 'feed' | 'cut';
const MOBILE_QUERY = '(max-width: 800px)';

/** The map plus at most one card over it, on every screen size. */
@Injectable({ providedIn: 'root' })
export class LayoutStore {
  readonly mobile = signal(matchMedia(MOBILE_QUERY).matches);
  /** null: just the map. */
  readonly section = signal<PanelId | null>(null);

  constructor() {
    matchMedia(MOBILE_QUERY).addEventListener?.('change', (e) => this.mobile.set(e.matches));
  }

  isOpen(id: PanelId): boolean {
    return this.section() === id;
  }
  open(id: PanelId): void {
    this.section.set(id);
  }
  collapse(id: PanelId): void {
    if (this.isOpen(id)) this.section.set(null);
  }
  close(): void {
    this.section.set(null);
  }
}
