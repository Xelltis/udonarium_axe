import en from '@axe/features/voice/i18n/en.json';
import ja from '@axe/features/voice/i18n/ja.json';
import ko from '@axe/features/voice/i18n/ko.json';
import zhHans from '@axe/features/voice/i18n/zh-Hans.json';
import zhHant from '@axe/features/voice/i18n/zh-Hant.json';
import type { Translation, TranslocoService } from '@jsverse/transloco';

/** The voice call's words in each language, under `voice.` in the app's dictionaries once installed. */
export const VOICE_WORDS: Readonly<Record<string, Translation>> = {
  ja,
  en,
  ko,
  'zh-Hans': zhHans,
  'zh-Hant': zhHant,
};

/**
 * Puts the voice call's words into the app's dictionaries: into each language already loaded, and
 * into each loaded later as it comes. They ship with the call's own parts rather than in the app's
 * dictionaries, so that builds made without the call carry none of them; a language not loaded yet
 * is left alone, as setting words in it would count it loaded and keep its own from being fetched.
 * Gives back what stops it.
 */
export function installVoiceWords(transloco: TranslocoService): () => void {
  const install = (lang: string) => {
    const words = VOICE_WORDS[lang];
    if (words) transloco.setTranslation({ voice: words }, lang, { merge: true, emitChange: true });
  };
  for (const lang of transloco.getTranslation().keys()) install(lang);
  const subscription = transloco.events$.subscribe((event) => {
    if (event.type === 'translationLoadSuccess' && !event.payload.scope) install(event.payload.langName);
  });
  return () => subscription.unsubscribe();
}
