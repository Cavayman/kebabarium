import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { PlacesFilter } from '../list/places.filter';
import { IconComponent } from '../ui/icon.component';

/** The search above the map; results appear in the list and on the map at once. */
@Component({
  selector: 'kb-search',
  imports: [IconComponent, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="glass" *transloco="let t">
      <kb-icon name="search" [size]="20" />
      <input type="search" autocomplete="off" enterkeyhint="search" [placeholder]="t('nav.search')" [attr.aria-label]="t('nav.search')" [value]="filter.query()"
        (focus)="opened.emit()" (input)="filter.query.set($any($event.target).value); opened.emit()" (keydown.enter)="first.emit(); $any($event.target).blur()" />
      <button type="button" [class.on]="filter.active()" [attr.aria-label]="t('nav.filters')" (click)="opened.emit()"><kb-icon name="filter" [size]="20" /></button>
    </label>
  `,
  styles: `
    :host { display: block; }
    label { display: flex; align-items: center; gap: 12px; height: 54px; padding: 0 5px 0 18px; border-radius: 27px; }
    label:focus-within { border-color: var(--acc); box-shadow: 0 0 0 2px var(--acc); }
    input { flex: 1; min-width: 0; height: 100%; padding: 0; border: 0; outline: 0; background: none; color: var(--fg); font: inherit; font-size: 16px; font-weight: 600; }
    input::placeholder { color: var(--dim); opacity: 1; }
    button { display: grid; place-items: center; flex: none; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 50%; background: var(--hover); color: var(--fg); cursor: pointer; }
    .on { background: var(--acc); color: var(--accent-ink); }
  `,
})
export class SearchBox {
  protected readonly filter = inject(PlacesFilter);
  readonly opened = output<void>();
  /** Enter: go to the best match. */
  readonly first = output<void>();
}
