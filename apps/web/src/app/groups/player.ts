import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { PlaceSummary } from '@kebabarium/shared';

export interface Player {
  tag?: string;
  badge?: string | null;
  paidAt?: number;
  serverTime?: number;
  wages?: number;
  shopCredit?: number;
  rookie?: number;
  regular?: number;
  ace?: number;
  auto?: number;
  power?: number;
  id: number;
  name: string;
  guest: number;
  cuts: number;
  revision: number;
  skin: number;
  items: { id: number; name: string; city: string }[];
}
export const skins = ['Mochi', 'Appa', 'Chili', 'Sakura', 'Wasabi', 'Miso'];
export const unlock = [0, 0, 0, 40, 120, 300];
export function level(cuts: number) {
  return 1 + Math.floor(Math.sqrt(cuts / 10));
}
export function mascot(skin: number, cuts: number) {
  return {
    id: [118, 116, 49, 165, 48, 12][skin]!,
    name: skins[skin],
    score: cuts >= 300 ? 5 : cuts >= 120 ? 4.8 : cuts >= 40 ? 4.4 : 3.8,
    status: 'open',
  } as PlaceSummary;
}
@Injectable({ providedIn: 'root' })
export class PlayerStore {
  private http = inject(HttpClient);
  readonly player = signal<Player | null>(null);
  flushGame?: () => Promise<boolean>;
  private request = 0;
  async load() {
    const id = ++this.request;
    const data = await firstValueFrom(this.http.get<Player | null>('/api/player'));
    if (id === this.request) this.player.set(data);
  }
  async guest(name: string) {
    ++this.request;
    this.player.set(await firstValueFrom(this.http.post<Player>('/api/player/guest', { name: name.trim() })));
  }
  async stamp(place: number) {
    const p = await firstValueFrom(this.http.put<Player>('/api/player/stamps/' + place, {}));
    this.player.set(p);
  }
}
