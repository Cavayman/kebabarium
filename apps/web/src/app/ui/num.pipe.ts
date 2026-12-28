import { inject, Pipe, type PipeTransform } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { asTimeLang } from './time';

/** A number the way the reader's language writes it: "4,8" in Ukrainian and Polish, "4.8" in English. Impure, so it follows a language switch. */
@Pipe({ name: 'num', pure: false })
export class NumPipe implements PipeTransform {
  private readonly i18n = inject(TranslocoService);

  transform(value: number, digits = 1): string {
    return value.toLocaleString(asTimeLang(this.i18n.getActiveLang()), { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
}
