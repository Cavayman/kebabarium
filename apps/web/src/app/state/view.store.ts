import { Injectable, signal } from '@angular/core';

export type View = 'map' | '3d' | 'dash';
const KEY = 'kb.view';

/** Remember the preferred view, defaulting to the marker map. */
@Injectable({ providedIn: 'root' })
export class ViewStore {
  readonly view = signal<View>(read());

  set(v: View): void {
    this.view.set(v);
    try {
      localStorage.setItem(KEY, v);
    } catch {
      /* private mode: just don't remember */
    }
  }
}

function read(): View {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'dash' || saved === '3d' ? saved : 'map';
  } catch {
    return 'map';
  }
}
