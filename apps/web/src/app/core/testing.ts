import { importProvidersFrom } from '@angular/core';
import { TranslocoTestingModule } from '@jsverse/transloco';
import pl from '../../../public/i18n/pl.json';
import en from '../../../public/i18n/en.json';
import uk from '../../../public/i18n/uk.json';

/** Real translations, loaded synchronously, for component tests. */
export function provideTestI18n(lang: 'uk' | 'en' | 'pl' = 'uk') {
  return importProvidersFrom(
    TranslocoTestingModule.forRoot({
      langs: { uk, en, pl },
      translocoConfig: { availableLangs: ['uk', 'en', 'pl'], defaultLang: lang, reRenderOnLangChange: true },
      preloadLangs: true,
    }),
  );
}
