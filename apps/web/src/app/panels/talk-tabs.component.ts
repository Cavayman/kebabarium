import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { LayoutStore } from '../state/layout.store';

/** Friends, the city chat and fresh reviews are one section of the bottom bar. */
@Component({
  selector: 'kb-talk-tabs',
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="seg" role="tablist" *transloco="let t">
      @for (id of tabs; track id) {
        <button type="button" role="tab" [class.on]="layout.isOpen(id)" [attr.aria-selected]="layout.isOpen(id)" (click)="layout.open(id)">{{ t('talk.' + id) }}</button>
      }
    </div>
  `,
  styles: `:host { display: block; flex: 1 1 100%; order: 1; margin-right: 4px; }`,
})
export class TalkTabs {
  readonly tabs = ['groups', 'chat', 'feed'] as const;
  protected readonly layout = inject(LayoutStore);
}
