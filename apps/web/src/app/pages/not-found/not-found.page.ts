import { ChangeDetectionStrategy, Component } from '@angular/core';
import { LogoMarkComponent } from '../../ui/icon.component';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

@Component({
  selector: 'kb-not-found',
  imports: [LogoMarkComponent,RouterLink, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="page glass" *transloco="let t">
      <kb-logo-mark [size]="46"/>
      <h1>{{ t('notFound.title') }}</h1>
      <a class="chip acc" routerLink="/">{{ t('notFound.back') }}</a>
    </main>
  `,
  styles: `
    .page { max-width: min(420px,calc(100% - 24px)); margin: 18dvh auto 0; padding: 28px; border-radius: 24px; text-align: center; }
    h1 { font-family: var(--font-display); font-size: 20px; margin: 18px 0; }
    .chip {min-height:44px;padding-inline:22px}
  `,
})
export class NotFoundPage {}
