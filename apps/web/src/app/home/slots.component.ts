import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type { PlaceSummary } from '@kebabarium/shared';
import { ratingLabel } from '../place/rating';
import { IconComponent } from '../ui/icon.component';

const symbols = ['wrap', 'seven', 'pepper', 'fries', 'ninja'] as const;
type SymbolId = typeof symbols[number];
const randomIndex = (count: number) => Math.floor(Math.random() * count);

/** Uniform draw without an immediate repeat if there's a choice. */
export function drawPlace(places: PlaceSummary[], previous?: number): PlaceSummary | undefined {
  const open = places.filter(p => p.status === 'open');
  const pool = open.length > 1 ? open.filter(p => p.id !== previous) : open;
  return pool[randomIndex(pool.length)];
}

@Component({
  selector: 'kb-slots',
  imports: [TranslocoDirective, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './slots.component.html',
  styleUrl: './slots.component.scss',
})
export class SlotsComponent {
  readonly places = input.required<PlaceSummary[]>();
  readonly city = input.required<string>();
  readonly scope = input.required<string>();
  readonly closed = output<void>();
  readonly pick = output<number>();
  readonly available = computed(() => this.places().filter(p => p.status === 'open'));
  readonly spinning = signal(false);
  readonly winner = signal<PlaceSummary | null>(null);
  readonly sharing = signal(false);
  readonly copied = signal(false);
  readonly fallback = signal('');
  readonly reels = signal<SymbolId[][]>([['wrap'], ['ninja'], ['seven']]);
  readonly mission = computed(() => 'slots.missions.' + this.reels()[0]![0]);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('machine');
  private readonly t = inject(TranslocoService);
  score(p: PlaceSummary): string {
    return ratingLabel(p, this.t.getActiveLang());
  }
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal());
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  spin(): void {
    if (this.spinning() || this.sharing()) return;
    const place = drawPlace(this.available(), this.winner()?.id);
    if (!place) return;
    const match = symbols[randomIndex(symbols.length)]!;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.copied.set(false);
    this.fallback.set('');
    this.winner.set(null);
    this.spinning.set(true);
    this.reels.update(old => old.map((strip, i) => {
      if (reduced) return [match];
      const middle = Array.from({length: 10 + i * 4}, (_, j) => symbols[(i + j) % symbols.length]!);
      return [strip[strip.length-1]!, ...middle, match];
    }));
    this.timer = setTimeout(() => {
      this.reels.set([[match], [match], [match]]);
      this.winner.set(place);
      this.spinning.set(false);
    }, reduced ? 0 : 1900);
  }

  async share(place: PlaceSummary): Promise<void> {
    if (this.sharing()) return;
    this.sharing.set(true);
    const text = this.t.translate('slots.invite', { name: place.name }) + (place.address ? ' · ' + place.address : '');
    const url = new URL('/' + encodeURIComponent(this.city()) + '/place/' + place.id, location.origin).href;
    const local = ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
    const invitation = local ? text : text + '\n' + url;
    try {
      if (navigator.share) {
        await navigator.share(local ? {text} : {text,url});
      } else {
        await navigator.clipboard.writeText(invitation);
        this.copied.set(true);
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) this.fallback.set(invitation);
    } finally {
      this.sharing.set(false);
    }
  }
}
