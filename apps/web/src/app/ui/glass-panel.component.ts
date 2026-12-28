import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { LayoutStore, type PanelId } from '../state/layout.store';
import { IconComponent } from './icon.component';

/** One compact see-through card over the map: beside it on wide screens, above the bottom bar on phones. */
@Component({
  selector: 'kb-glass-panel',
  imports: [IconComponent, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'glass', role: 'region', '[attr.aria-label]': 'title()', '(document:keydown.escape)': 'escape()' },
  template: `
    <header *transloco="let t">
      <h2>{{ title() }}</h2>
      <ng-content select="[panel-extra]" />
      <button class="mini" type="button" (click)="close()" [attr.aria-label]="t('layout.close')"><kb-icon name="close" [size]="16" /></button>
    </header>
    <div class="body"><ng-content /></div>
  `,
  styleUrl: './glass-panel.component.scss',
})
export class GlassPanelComponent {
  readonly panelId = input.required<PanelId>();
  readonly title = input.required<string>();
  readonly closed = output<void>();
  private readonly layout = inject(LayoutStore);

  close(): void {
    this.layout.collapse(this.panelId());
    this.closed.emit();
  }

  escape(): void {
    // An open dialog, or a place card in front of this panel, takes the key first.
    if (this.layout.isOpen(this.panelId()) && !document.querySelector('dialog[open], kb-place-card')) this.close();
  }
}
