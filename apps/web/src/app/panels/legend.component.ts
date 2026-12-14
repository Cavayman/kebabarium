import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

@Component({
  selector: 'kb-legend',
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="legend glass" *transloco="let t">
      <b>{{ t('legend.caption') }}</b>
      <span>{{ t('legend.flies') }}</span>
    </div>
  `,
  styles: `
    :host { position: absolute; left: 12px; bottom: 14px; z-index: 3; }
    .legend { width: 200px; padding: 8px 12px; font-size: 11px; color: var(--dim); border-radius: 16px; }
    b { display: block; color: var(--acc2); margin-bottom: 4px; }
    @media (max-width: 560px) { :host { display: none; } }
  `,
})
export class LegendComponent {}
