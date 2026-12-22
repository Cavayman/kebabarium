import { inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../core/api.service';

/**
 * Long admin jobs that run as a loop of server chunks (a full city scan, Google ratings for every place).
 * Root-scoped so the progress survives switching admin tabs.
 */
@Injectable({ providedIn: 'root' })
export class AdminJobs {
  private readonly api = inject(ApiService);

  readonly scanning = signal(false);
  readonly scanCity = signal<string | null>(null);
  readonly scanDone = signal(0);
  readonly scanTotal = signal(0);
  readonly scanAdded = signal(0);
  readonly scanError = signal<string | null>(null);

  readonly stopping=signal(false);
  readonly calls=signal(0);
  readonly paused=signal(false);
  readonly ratingCity=signal('');
  readonly reviews=signal(0);
  readonly rating = signal(false);
  readonly ratingDone = signal(0);
  readonly ratingTotal = signal(0);
  readonly ratingError = signal<string | null>(null);

  /** One full pass over a city: the server does a chunk per request, we keep asking until every pair is covered. */
  async scanAll(city: string,resume=false): Promise<void> {
    if (this.scanning()||this.rating()) return;
    const keep=resume&&city===this.scanCity()&&this.scanDone()<this.scanTotal();
    this.stopping.set(false);
    this.paused.set(false);
    this.scanning.set(true);
    this.scanCity.set(city);
    if(!keep){
      this.scanDone.set(0);
      this.scanTotal.set(0);
      this.scanAdded.set(0);
      this.calls.set(0);
    }
    this.scanError.set(null);
    try {
      for (;;) {
        const r = await firstValueFrom(this.api.admin.scan(city,this.scanTotal()-this.scanDone()||undefined));
        this.calls.update(n=>n+r.callsUsed);
        if(this.scanTotal()&&this.scanTotal()!==r.total){this.scanError.set('settings_changed');break;}
        this.scanTotal.set(r.total);
        this.scanDone.update((d) => Math.min(r.total, d + r.done));
        this.scanAdded.update((a) => a + r.placesAdded);
        const blocked=r.notes.find(n=>n.startsWith('budget_exhausted')||n==='google_not_configured');
        if(r.error||blocked){this.scanError.set(r.error||blocked!);break;}
        // A dense tile can spend the entire chunk on new details before completing a single pair.
        if (r.done === 0 && !r.placesAdded && !r.notes.includes('needs_specialty_review') && !r.detailsFetched) {
          this.scanError.set(r.error || r.notes.join(', ') || 'no progress');
          break;
        }
        if (this.scanDone() >= r.total) break;
        if(this.stopping()){this.paused.set(true);break;}
      }
    } catch (e) {
      this.scanError.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.stopping.set(false);
      this.scanning.set(false);
    }
  }

  /** Google ratings + reviews for every never-rated place (all cities), one server chunk per request. */
  async pullRatings(city:string): Promise<void> {
    if (this.rating()||this.scanning()) return;
    this.ratingCity.set(city);
    this.reviews.set(0);
    this.stopping.set(false);
    this.rating.set(true);
    this.ratingDone.set(0);
    this.ratingTotal.set(0);
    this.ratingError.set(null);
    try {
      for (;;) {
        const r = await firstValueFrom(this.api.admin.ratings(city));
        this.ratingDone.update((d) => d + r.done);
        this.ratingTotal.set(this.ratingDone() + r.remaining);
        this.reviews.update(n=>n+r.externalAdded);
        if(r.error||r.notes.length){this.ratingError.set(r.error||r.notes.join(', '));break;}
        if (r.remaining === 0||this.stopping()) break;
        if (r.done === 0) {
          this.ratingError.set(r.error || r.notes.join(', ') || 'no progress');
          break;
        }
      }
    } catch (e) {
      this.ratingError.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.rating.set(false);
      this.stopping.set(false);
    }
  }
}
