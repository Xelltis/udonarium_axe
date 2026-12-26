import { readFileSync } from 'node:fs';

import { chatFontsNamedIn } from '@axe/domain/chat/chat-decoration';
import { CUT_IN_FONT_PRESETS } from '@axe/domain/media/cut-in-font-presets';
import { APP_LANGUAGES } from '@axe/testing/app-words';

describe('the kinds of lettering a cut-in offers', () => {
  it('ends every list of fonts in a generic family, for a screen that has none of them', () => {
    for (const preset of CUT_IN_FONT_PRESETS.filter((each) => each.fontFamily.length > 0)) {
      expect(preset.fontFamily, preset.id).toMatch(/(sans-serif|serif|monospace)$/);
    }
  });

  it('starts with the default, which writes no font at all', () => {
    expect(CUT_IN_FONT_PRESETS[0]).toEqual({ id: 'default', fontFamily: '' });
  });

  it('offers the Mincho with blood running down it, which a screen fetches as it draws it', () => {
    const blood = CUT_IN_FONT_PRESETS.find((preset) => preset.id === 'blood');
    expect(chatFontsNamedIn(blood!.fontFamily)).toEqual(['blood']);
    for (const preset of CUT_IN_FONT_PRESETS.filter((each) => each.id !== 'blood')) {
      expect(chatFontsNamedIn(preset.fontFamily), preset.id).toEqual([]);
    }
  });

  it.each(APP_LANGUAGES)('names every one in %s', (lang) => {
    const dictionary = JSON.parse(readFileSync(`src/assets/i18n/${lang}.json`, 'utf-8'));
    const names = dictionary.feature.media.cutInEditor.fontPresets as Record<string, string>;

    for (const preset of CUT_IN_FONT_PRESETS) expect(names[preset.id], preset.id).toBeTruthy();
  });
});
