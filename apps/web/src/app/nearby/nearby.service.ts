import { inject, Injectable, signal } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import type { NearResponse } from '@kebabarium/shared';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../core/api.service';
import { ConfigStore } from '../core/config.store';
import { metersPerPixel, type LngLat } from '../map/map-provider';
import type { Radar } from '../map/radar';
import { ToastService } from '../ui/toast';

export type Radius = 1 | 2 | 5;
export type NearPhase = 'idle' | 'locating' | 'pick' | 'scanning' | 'done';

/** What the nearby flow needs from the page that owns the map. */
export interface NearbyHost {
  currentCity?(): string;
  switchCity?(slug: string): Promise<boolean>;
  flyTo(c: LngLat, zoom: number, pitch?: number): Promise<void>;
  radar(): Radar | null;
  celebrate?(id: number): void;
  /** Only these columns stay lit; null = all lit. */
  setLit(ids: Set<number> | null): void;
}

const ZOOM: Record<Radius, number> = { 1: 14.2, 2: 13.4, 5: 12.2 };
const REVEAL_MS = 620;
const GPS_TIMEOUT_MS = 8000;

/** Leave room at the edges for the score bubbles, especially in portrait. */
function scanZoom(c: LngLat, km: Radius): number {
  const radiusPx = .41 * Math.min(innerWidth, innerHeight);
  return Math.min(ZOOM[km], Math.log2(radiusPx * metersPerPixel(c.lat, 0) / (km * 1000)));
}

/** "Поруч": GPS → fly → radar scan → nearby list; manual point when GPS is unavailable (spec §2). */
@Injectable()
export class NearbyService {
  private readonly api = inject(ApiService);
  private readonly cfg = inject(ConfigStore);
  private readonly toast = inject(ToastService);
  private readonly t = inject(TranslocoService);
  private host: NearbyHost | null = null;
  private run = 0;

  readonly phase = signal<NearPhase>('idle');
  readonly manual = signal(false);
  switchingTo: string | null = null;
  readonly center = signal<LngLat | null>(null);
  readonly result = signal<NearResponse | null>(null);

  attach(host: NearbyHost): void {
    this.host = host;
  }

  async start(manual = false): Promise<void> {
    this.close();
    if (manual) {
      this.manual.set(true);
      this.phase.set('pick');
      return;
    }
    const run = this.run;
    this.phase.set('locating');
    this.toast.show(this.t.translate('near.locating'), 2500);
    const pos = await this.locate();
    if (run !== this.run) return;
    const city = pos && this.cityAt(pos);
    if (!pos || !city) {
      this.manual.set(true);
      this.phase.set('pick');
      this.toast.show(this.t.translate('near.noGps'), 6000);
      return;
    }
    if (this.host?.switchCity && this.host.currentCity?.() !== city.slug) {
      this.switchingTo = city.slug;
      const switched = await this.host.switchCity(city.slug).catch(() => false);
      if (run !== this.run) return;
      this.switchingTo = null;
      if (!switched || this.host.currentCity?.() !== city.slug) {
        this.manual.set(true);
        this.phase.set('pick');
        return;
      }
    }
    await this.scan(pos);
  }

  /** In pick mode the next map click becomes the search point. Returns true when consumed. */
  mapClicked(c: LngLat): boolean {
    if (this.phase() !== 'pick') return false;
    const city = this.cityAt(c);
    if (!city || (this.host?.currentCity && this.host.currentCity() !== city.slug)) {
      this.toast.show(this.t.translate('near.outside'));
      return true;
    }
    void this.scan(c);
    return true;
  }

  setRadius(r: Radius): Promise<void> {
    const c = this.center();
    return c ? this.scan(c, r) : Promise.resolve();
  }

  close(): void {
    this.run++;
    this.manual.set(false);
    this.switchingTo = null;
    this.host?.radar()?.hide();
    this.center.set(null);
    this.host?.setLit(null);
    this.result.set(null);
    this.phase.set('idle');
  }

  private async scan(c: LngLat, r?: Radius): Promise<void> {
    const run = ++this.run;
    this.center.set(c);
    if (this.result()) this.host?.setLit(null);
    this.phase.set('scanning');
    this.host?.radar()?.show(c, r ?? 1);
    this.toast.show(this.t.translate('near.scanning'), 1800);
    const request = firstValueFrom(this.api.near(c.lat, c.lng, r)).catch(() => null);
    // A quick response can widen the first flight. Don't stall the camera on a slow network.
    const early = r ? null : await Promise.race([request, new Promise<null>(ok => setTimeout(() => ok(null), 150))]);
    if (run !== this.run) return;
    const initial = r ?? early?.radiusKm ?? 1;
    if (initial !== (r ?? 1)) this.host?.radar()?.setRadius(initial);
    const [res] = await Promise.all([request, this.host?.flyTo(c, scanZoom(c,initial), 45)]);
    if (run !== this.run) return;
    const km = (res?.radiusKm ?? r ?? 1) as Radius;
    if (km !== initial) {
      this.host?.radar()?.setRadius(km);
      await this.host?.flyTo(c, scanZoom(c,km), 45);
      if (run !== this.run) return;
    }
    const result = res ?? { radiusKm: km, autoWidened: false, items: [] };
    this.host?.radar()?.reveal(result.items);
    if (result.items[0]) this.host?.celebrate?.(result.items[0].id);
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      await new Promise(ok => setTimeout(ok, REVEAL_MS));
    if (run !== this.run) return;
    this.host?.radar()?.finish();
    this.host?.setLit(new Set(result.items.map((i) => i.id)));
    this.result.set(result);
    this.phase.set('done');
  }

  private cityAt(p: LngLat) {
    return this.cfg.cities().find((c) => p.lng >= c.bbox[0] && p.lat >= c.bbox[1] && p.lng <= c.bbox[2] && p.lat <= c.bbox[3]);
  }

  private locate(): Promise<LngLat | null> {
    if (!('geolocation' in navigator)) return Promise.resolve(null);
    return new Promise<LngLat | null>((resolve) =>
      navigator.geolocation.getCurrentPosition(
        (p) => resolve(p.coords.accuracy > 1000 ? null : { lat: p.coords.latitude, lng: p.coords.longitude }),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: GPS_TIMEOUT_MS, maximumAge: 0 },
      ),
    ).catch(() => null);
  }
}
