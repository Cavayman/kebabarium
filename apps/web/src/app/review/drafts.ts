import { Injectable } from '@angular/core';

export interface Draft { stars: number; text: string; nickname: string }

/** Unsent ratings by place, so closing a card or signing in never loses the words. */
@Injectable({ providedIn: 'root' })
export class ReviewDrafts {
  private readonly drafts = new Map<number, Draft>();
  get(placeId: number): Draft {
    return this.drafts.get(placeId) ?? { stars: 0, text: '', nickname: '' };
  }
  keep(placeId: number, draft: Draft): void {
    this.drafts.set(placeId, draft);
  }
  drop(placeId: number): void {
    this.drafts.delete(placeId);
  }
}
