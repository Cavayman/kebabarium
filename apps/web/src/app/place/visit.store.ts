import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';

export interface Trip { id: number; name: string; city: string; at: number }
const KEY = 'kb.trip.v1';
/** A quick look at the route is not a visit. */
export const AWAY_MS = 10 * 60_000;
const EXPIRES_MS = 24 * 3600_000;

function read(): Trip | null {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Trip | null;
    return t && Number.isInteger(t.id) && typeof t.name === 'string' && typeof t.city === 'string' && Number.isFinite(t.at) ? t : null;
  } catch {
    return null;
  }
}

/** Remembers, on this device only, where the visitor asked directions to, and asks once how it was after they come back. */
@Injectable({ providedIn: 'root' })
export class VisitStore {
  private readonly trip = signal(read());
  private readonly now = signal(Date.now());
  /** Stays until answered, also after a reload. */
  readonly asking = computed(() => {
    const t = this.trip();
    const away = t ? this.now() - t.at : 0;
    return t && away >= AWAY_MS && away < EXPIRES_MS ? t : null;
  });

  constructor() {
    const back = () => { if (!document.hidden) this.now.set(Date.now()); };
    document.addEventListener('visibilitychange', back);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('visibilitychange', back));
  }

  going(place: { id: number; name: string }, city: string): void {
    this.save({ id: place.id, name: place.name, city, at: Date.now() });
  }

  answered(): void {
    this.save(null);
  }

  private save(trip: Trip | null): void {
    this.trip.set(trip);
    this.now.set(Date.now());
    try {
      if (trip) localStorage.setItem(KEY, JSON.stringify(trip));
      else localStorage.removeItem(KEY);
    } catch { /* this visit only */ }
  }
}
