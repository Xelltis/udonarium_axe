import { InjectionToken } from '@angular/core';
import { BrowserTranslator } from '@axe/core/translate/browser-translator';

/** The browser's own translation, which a spec gives a stand-in for. */
export const BROWSER_TRANSLATOR = new InjectionToken<
  Pick<BrowserTranslator, 'isOffered' | 'isJustPressed' | 'standingOf' | 'make' | 'tongueOf'>
>('BROWSER_TRANSLATOR', { providedIn: 'root', factory: () => new BrowserTranslator() });
