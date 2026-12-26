import { readLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { environment } from '@env/environment';
import { TranslocoConfig } from '@jsverse/transloco';

export const SUPPORTED_LANGS = ['ja', 'en', 'ko', 'zh-Hans', 'zh-Hant'] as const;
export type SupportedLang = (typeof SUPPORTED_LANGS)[number];

/** What a button too narrow for a language's name writes for it. */
export const LANG_MARKS: Readonly<Record<SupportedLang, string>> = {
  ja: 'JA',
  en: 'EN',
  ko: 'KO',
  'zh-Hans': '简',
  'zh-Hant': '繁',
};

export const transLocoConfig: Partial<TranslocoConfig> = {
  availableLangs: [...SUPPORTED_LANGS],
  defaultLang: 'ja',
  fallbackLang: 'ja',
  reRenderOnLangChange: true,
  prodMode: environment.production,
};

/**
 * The language to start in: the one chosen before in this browser, else the browser's own if
 * supported.
 *
 * A Chinese browser starts in the characters its region writes, Traditional in Taiwan, Hong Kong and
 * Macau, unless it names the characters itself. Browsers in none of the languages start in English.
 * `index.html` settles the same language by itself before the app starts, and is changed along with this.
 */
export function detectInitialLang(): SupportedLang {
  const stored = readLocal(STORAGE_KEYS.language);
  if (isSupportedLang(stored)) return stored;
  const nav = typeof navigator !== 'undefined' ? navigator.language.toLowerCase() : '';
  if (nav.startsWith('ja')) return 'ja';
  if (nav.startsWith('ko')) return 'ko';
  if (/^zh\b/.test(nav)) return /hant|^zh-(tw|hk|mo)\b/.test(nav) ? 'zh-Hant' : 'zh-Hans';
  return 'en';
}

/** Whether a value names a language the interface has translations for. */
export function isSupportedLang(value: unknown): value is SupportedLang {
  return typeof value === 'string' && (SUPPORTED_LANGS as readonly string[]).includes(value);
}
