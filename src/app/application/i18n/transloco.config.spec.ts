import { readFileSync } from 'node:fs';

import { detectInitialLang, SUPPORTED_LANGS } from '@axe/application/i18n/transloco.config';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { refuseLocalStorage } from '@axe/testing/refused-storage';

/** What a browser says its own language is, and the language the screen starts in for it. */
const BROWSERS = [
  ['ja', 'ja'],
  ['ja-JP', 'ja'],
  ['ko-KR', 'ko'],
  ['en-US', 'en'],
  ['fr', 'en'],
  ['zh', 'zh-Hans'],
  ['zh-CN', 'zh-Hans'],
  ['zh-SG', 'zh-Hans'],
  ['zh-TW', 'zh-Hant'],
  ['zh-HK', 'zh-Hant'],
  ['zh-MO', 'zh-Hant'],
  ['zh-Hant', 'zh-Hant'],
  ['zh-Hant-TW', 'zh-Hant'],
  ['zh-Hans-HK', 'zh-Hans'],
] as const;

/** The language the page settles before the app starts, by running its own first script. */
function settledByPage(browser: string, stored: string | null): string {
  const script = /<script>([\s\S]*?)<\/script>/.exec(readFileSync('src/index.html', 'utf-8'))![1];
  const root = { lang: '' };
  new Function('localStorage', 'navigator', 'document', script)(
    { getItem: (key: string) => (key === STORAGE_KEYS.language ? stored : null) },
    { language: browser },
    { documentElement: root }
  );
  return root.lang;
}

describe('detectInitialLang()', () => {
  beforeEach(() => localStorage.removeItem(STORAGE_KEYS.language));
  afterEach(() => vi.restoreAllMocks());

  it.each(BROWSERS)('starts a browser in %s in %s, and so does the page before the app is there', (browser, lang) => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue(browser);

    expect(detectInitialLang()).toBe(lang);
    expect(settledByPage(browser, null)).toBe(lang);
  });

  it('goes by what was chosen before, and so does the page', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('ja');
    for (const lang of SUPPORTED_LANGS) {
      localStorage.setItem(STORAGE_KEYS.language, lang);

      expect(detectInitialLang()).toBe(lang);
      expect(settledByPage('ja', lang)).toBe(lang);
    }
  });

  it('goes by the browser’s own language where the browser refuses to say what was chosen before', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('zh-TW');
    refuseLocalStorage();

    expect(detectInitialLang()).toBe('zh-Hant');
  });
});
