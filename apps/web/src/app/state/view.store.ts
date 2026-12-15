import { Injectable, signal } from '@angular/core';

export type View = 'map' | '3d' | 'dash';

/** View changes last for the current app session only. */
@Injectable({ providedIn: 'root' })
export class ViewStore {
  readonly view = signal<View>('3d');

  set(v: View): void {
    this.view.set(v);
  }
}
