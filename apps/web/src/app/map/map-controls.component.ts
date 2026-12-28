import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { ViewStore } from '../state/view.store';
import { IconComponent } from '../ui/icon.component';

@Component({
  selector: 'kb-map-controls',
  imports: [IconComponent, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *transloco="let t">
      <button type="button" class="glass flat" [attr.aria-label]="t(view.view() === '3d' ? 'nav.flat' : 'nav.tilted')" (click)="view.set(view.view() === '3d' ? 'map' : '3d')">{{ view.view() === '3d' ? '2D' : '3D' }}</button>
      <button type="button" class="glass step" [attr.aria-label]="t('nav.zoomIn')" (click)="zoom.emit(1)">+</button>
      <button type="button" class="glass step" [attr.aria-label]="t('nav.zoomOut')" (click)="zoom.emit(-1)">−</button>
      <button type="button" class="glass" [attr.aria-label]="t('nav.locate')" [title]="t('near.manual')" (click)="near.emit($event.shiftKey)"><kb-icon name="locate" [size]="21" /></button>
    </ng-container>
  `,
  styles: `
    :host { position: absolute; z-index: 4; right: 24px; bottom: var(--dock-bottom); display: grid; gap: 10px; }
    button { display: grid; place-items: center; width: 50px; height: 50px; padding: 0; border-radius: 50%; color: var(--fg); font: 700 24px/1 var(--font-body); cursor: pointer; }
    button:hover { border-color: var(--acc); }
    .flat { font-size: 15px; }
    @media (max-width: 800px) { :host { right: 10px; bottom: calc(var(--dock-space) + 62px); gap: 8px; } button { width: 46px; height: 46px; } .step { display: none; } }
  `,
})
export class MapControls {
  protected readonly view = inject(ViewStore);
  readonly zoom = output<number>();
  /** true: choose the point by hand instead of using the location. */
  readonly near = output<boolean>();
}
