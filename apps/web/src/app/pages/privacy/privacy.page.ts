import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { PageHeader, mapOrigin } from '../../nav/page-header';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { toSignal } from '@angular/core/rxjs-interop';

/** Required for Meta app review (Threads) and honest towards visitors. */
@Component({
  selector: 'kb-privacy',
  imports: [PageHeader, TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './privacy.page.html',
  styleUrl: './privacy.page.scss',
})
export class PrivacyPage {
  readonly city=mapOrigin(inject(ActivatedRoute).snapshot.queryParamMap.get('city'));
  readonly lang = toSignal(inject(TranslocoService).langChanges$, { initialValue: 'uk' });
  readonly updated = '2026-12-19';
}
