import { readFileSync } from 'node:fs';

import { SUPPORTED_LANGS } from '@axe/application/i18n/transloco.config';

/** Every language the screen is in, for a spec of what each of the dictionaries has to hold. */
export const APP_LANGUAGES = SUPPORTED_LANGS;

/**
 * A language's words as a build carrying everything speaks them: the app's own, and the voice call's,
 * which the experimental build puts under `voice.` as it starts (see `installVoiceWords`).
 */
export function appWordsOf(lang: string): Record<string, unknown> {
  const read = (path: string) => JSON.parse(readFileSync(path, 'utf-8')) as Record<string, unknown>;
  return { ...read(`src/assets/i18n/${lang}.json`), voice: read(`src/app/features/voice/i18n/${lang}.json`) };
}
