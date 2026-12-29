import { inject, provideAppInitializer, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { LanguageService } from '@axe/application/i18n/language.service';
import { transLocoConfig } from '@axe/application/i18n/transloco.config';
import { TranslocoHttpLoader } from '@axe/application/i18n/transloco-http-loader';
import { WatchPageComponent } from '@axe/features/watch/watch-page/watch-page.component';
import { provideTransloco } from '@jsverse/transloco';

/** Puts the page that shows a replay up in the place of the app, with the words of this browser's language and no more. */
export async function showWatchPage(): Promise<void> {
  document.querySelector('root')?.replaceWith(document.createElement('watch-page'));
  await bootstrapApplication(WatchPageComponent, {
    providers: [
      provideZonelessChangeDetection(),
      provideTransloco({ config: transLocoConfig, loader: TranslocoHttpLoader }),
      provideAppInitializer(() => inject(LanguageService).initialize()),
    ],
  });
}
