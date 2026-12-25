import { Injectable } from '@angular/core';
import { Translation, TranslocoLoader } from '@jsverse/transloco';
import { version as APP_VERSION } from '@pkg';
import { defer, Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class TranslocoHttpLoader implements TranslocoLoader {
  /**
   * Fetches the translation file for a language from the bundled assets. The app's version goes in
   * its address, so that a release is never read with the file a browser kept from one before,
   * which lacks the words the new one added and shows their keys in their place.
   *
   * It is the page's own `fetch` that asks, as the page asks ahead for the same file before the app starts:
   * Angular's client for it would be loaded with the first screen, and this is all it would be used for.
   * The file is asked for afresh each time the answer is subscribed to, which is how the library tries
   * again after a failure.
   */
  getTranslation(lang: string): Observable<Translation> {
    const url = `assets/i18n/${lang}.json?v=${encodeURIComponent(APP_VERSION)}`;
    return defer(async () => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${url} was answered with ${response.status}`);
      return (await response.json()) as Translation;
    });
  }
}
