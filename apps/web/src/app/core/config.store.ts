import { inject, Injectable, signal } from '@angular/core';
import type { City, RuntimeConfig } from '@kebabarium/shared';
import { firstValueFrom } from 'rxjs';
import { ApiService } from './api.service';

/** Runtime config + city list, loaded once per page load. */
@Injectable({ providedIn: 'root' })
export class ConfigStore {
  private readonly api = inject(ApiService);
  readonly config = signal<RuntimeConfig | null>(null);
  readonly cities = signal<City[]>([]);
  private loading: Promise<void> | null = null;

  load(): Promise<void> {
    const loader=document.getElementById("city-start") || /^\/(lviv|sumy)?$/.test(location.pathname)
      ? import('../map/google-map.provider').catch(()=>null) : null;
    this.loading ??= Promise.all([firstValueFrom(this.api.config()).then(cfg=>{
      const key=cfg.mapsBrowserKey;
      if(cfg.mapProvider==='google' && key && loader){
        void loader.then(m=>m?.loadGoogleMap(key)).catch(()=>{});
      }
      return cfg;
    }), firstValueFrom(this.api.cities())]).then(([cfg, cities]) => {
      this.config.set(cfg);
      this.cities.set(cities);
    }).catch(error=>{this.loading=null;throw error;});
    return this.loading;
  }
}

/** Genitive city names for "Топ Львова" (uk); English uses nameEn. */
const GENITIVE: Record<string, string> = { lviv: 'Львова', sumy: 'Сум', kyiv: 'Києва', warszawa:'Варшави', warsaw: 'Варшави', odesa: 'Одеси', kharkiv: 'Харкова', ternopil: 'Тернополя', lutsk: 'Луцька' };
export const localAddress=(s:string|null|undefined,lang:string)=>lang==='pl'?s?.replace(/, Польща$/,', Polska'):s;
export const localizedCity=(c:City,lang:string)=>lang==='uk'?c.name:
  (lang==='pl' && c.slug==='lviv'?'Lwów':c.nameEn||c.name);
export const cityTitle = (c: City, lang: string) => (lang !== 'uk' ? localizedCity(c,lang) : (GENITIVE[c.slug] ?? c.name));
