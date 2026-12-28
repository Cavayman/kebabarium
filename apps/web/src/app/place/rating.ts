import type { PlaceSummary } from '@kebabarium/shared';
import { asTimeLang } from '../ui/time';

export interface ShownRating { value: number; source: 'google' | 'ours'; count: number }
type Rated = Partial<Pick<PlaceSummary, 'googleRating' | 'googleRatingCount' | 'ourScore' | 'ourCount'>>;

/** The one rating a small badge can hold, never a mix: Google where it exists, otherwise ours. The source is always named next to it. */
export function shownRating(p: Rated): ShownRating | null {
  if (p.googleRating != null) return { value: p.googleRating, source: 'google', count: p.googleRatingCount ?? 0 };
  if (p.ourScore != null) return { value: p.ourScore, source: 'ours', count: p.ourCount ?? 0 };
  return null;
}

/** The same rating as short text, "4,9"; empty when nobody rated the place. */
export function ratingLabel(p: Rated, lang: string): string {
  return shownRating(p)?.value.toLocaleString(asTimeLang(lang), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) ?? '';
}
