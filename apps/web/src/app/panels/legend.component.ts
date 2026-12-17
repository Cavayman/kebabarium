import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

@Component({
  selector: 'kb-legend',
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="legend glass" *transloco="let t">
      <b>{{ t('legend.caption') }}</b>
      <div class="tiers">
        <span>{{ t('legend.flies') }}<i>&lt; 3</i></span>
        <span>{{ t('legend.lean') }}<i>3–3.9</i></span>
        <span>{{ t('legend.ninja') }}<i>4–4.6</i></span>
        <span>{{ t('legend.elite') }}<i>4.7–4.8</i></span>
        <span>👑 {{ t('legend.max') }}<i>4.9+</i></span>
      </div>
    </div>
  `,
  styles: `
    :host { position: absolute; left: 12px; bottom: 14px; z-index: 3; }
    .legend { width: 282px; padding: 8px 12px; font-size: 11px; color: var(--dim); border-radius: 16px; }
    b { display: block; color: var(--text, white); margin-bottom: 7px; }
    .tiers { display: flex; justify-content: space-between; font-weight: 700; color: #c5cbec; }
    span:first-child { color: #c49bff; }
    span:nth-child(2) {color:#90ccff}
    span:last-child { color: #ffcf57; }
    i { display: block; font-size: 10px; line-height: 1.5; font-style: normal; }
    @media (max-width: 800px) { :host { display: none; } }
  `,
})
export class LegendComponent {}
