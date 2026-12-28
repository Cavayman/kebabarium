import { PlayerStore } from '../groups/player';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  effect,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type { ApiErrorBody, PlaceSummary, ReviewResult } from '@kebabarium/shared';
import { AuthStore } from '../auth/auth.store';
import { AuthUiStore } from '../auth/auth-ui.store';
import { ApiService } from '../core/api.service';
import { ConfigStore } from '../core/config.store';
import { IconComponent } from '../ui/icon.component';
import { ReviewDrafts } from './drafts';
import { renderTurnstile, type TurnstileWidget } from './turnstile';

const MAX_TEXT = 280;

/** Rating a place inside its own card: stars, an optional line of text and the button, all at once. */
@Component({
  selector: 'kb-review-form',
  imports: [IconComponent, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './review-form.component.html',
  styleUrl: './review-form.component.scss',
})
export class ReviewFormComponent {
  private readonly passport = inject(PlayerStore);
  private readonly drafts = inject(ReviewDrafts);
  readonly place = input.required<Pick<PlaceSummary, 'id' | 'name' | 'status'>>();
  /** Stars chosen before the form opened (the question after a trip). */
  readonly initial = input(0);
  /** Lets the character react to the choice. */
  readonly starsChange = output<number>();
  readonly closed = output<void>();
  readonly submitted = output<ReviewResult & { placeId: number }>();

  protected readonly auth = inject(AuthStore);
  protected readonly ui = inject(AuthUiStore);
  private readonly api = inject(ApiService);
  private readonly cfg = inject(ConfigStore);
  readonly needsLogin = computed(() => !this.auth.me() && !this.cfg.config()?.allowGuestReviews);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly id = computed(() => this.place().id);
  private owner?: number;
  private readonly t = inject(TranslocoService);

  readonly maxText = MAX_TEXT;
  readonly stars = signal(0);
  readonly hover = signal(0);
  readonly text = signal('');
  readonly nickname = signal('');
  readonly error = signal<string | null>(null);
  readonly sending = signal(false);
  private token: string | null = null;
  private widget: TurnstileWidget | null = null;

  private readonly turnstileEl = viewChild<ElementRef<HTMLElement>>('turnstile');

  readonly words = computed(() => this.t.translateObject<string[]>('review.words') ?? []);

  constructor() {
    const destroy = inject(DestroyRef);
    effect(() => {
      const id = this.id();
      const initial = this.initial();
      untracked(() => {
        const draft = this.drafts.get(id);
        this.stars.set(initial || draft.stars);
        this.text.set(draft.text);
        this.nickname.set(draft.nickname);
        this.starsChange.emit(this.stars());
        this.owner = id;
      });
    });
    effect(() => {
      const draft = { stars: this.stars(), text: this.text(), nickname: this.nickname() };
      if (this.owner === untracked(this.id)) this.drafts.keep(this.owner, draft);
    });
    afterNextRender(() => {
      this.host.nativeElement.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      const key = this.cfg.config()?.turnstileSiteKey;
      const el = this.turnstileEl()?.nativeElement;
      if (key && el && !this.auth.me() && !this.needsLogin()) {
        void renderTurnstile(el, key, (tok) => (this.token = tok))
          .then((w) => {
            this.widget = w;
            destroy.onDestroy(() => w.remove());
          })
          .catch(() => this.error.set(this.t.translate('review.errBot')));
      }
    });
  }

  choose(n: number): void {
    this.stars.set(n);
    this.error.set(null);
    this.starsChange.emit(n);
  }

  send(): void {
    if (this.sending() || this.ui.loginOpen() || this.ui.nicknameOpen()) return;
    if (this.needsLogin()) {
      this.error.set(null);
      this.ui.loginOpen.set(true);
      return;
    }
    const place = this.place();
    if (place.status === 'dead') return this.error.set(this.t.translate('review.errClosed'));
    if (!this.stars()) return this.error.set(this.t.translate('review.errStars'));
    this.error.set(null);
    this.sending.set(true);
    const text = this.text().trim();
    const nickname = this.nickname().trim();
    this.api
      .submitReview(place.id, {
        stars: this.stars() as 1 | 2 | 3 | 4 | 5,
        ...(text ? { text } : {}),
        ...(nickname && !this.auth.me() ? { nickname } : {}),
        ...(this.token ? { turnstileToken: this.token } : {}),
      })
      .subscribe({
        next: (r) => {
          this.sending.set(false);
          if(r.status==='published') void this.passport.refreshPassport().catch(()=>{});
          this.drafts.drop(place.id);
          this.owner = undefined;
          this.submitted.emit({ ...r, placeId: place.id });
          this.closed.emit();
        },
        error: (e: HttpErrorResponse) => {
          this.sending.set(false);
          if (e.status === 401) {
            this.auth.me.set(null);
            this.ui.loginOpen.set(true);
            return;
          }
          // the token was consumed server-side: get a fresh one for the next attempt
          this.token = null;
          this.widget?.reset();
          this.error.set(this.messageFor(e));
        },
      });
  }

  private messageFor(e: HttpErrorResponse): string {
    const body = e.error as ApiErrorBody | null;
    switch (body?.error?.code) {
      case 'cooldown':
        return this.t.translate('review.errCooldown', { days: Math.max(1, Math.ceil((body.error.retryAfterSec ?? 86400) / 86400)) });
      case 'rate_limited':
        return this.t.translate('review.errRate');
      case 'banned':
        return this.t.translate('review.errBanned');
      case 'turnstile_failed':
        return this.t.translate('review.errBot');
      case 'place_closed':
        return this.t.translate('review.errClosed');
      default:
        return this.t.translate('review.errNetwork');
    }
  }
}
