import {
  ChangeCount,
  CHANGES_WINDOW_MS,
  mayUseExtension,
  MOST_CHANGES,
  OPEN_EXTENSION_RULES,
  readExtensionRules,
  writeExtensionRules,
} from '@axe/domain/extension/extension-rules';

describe('which extensions a room lets run', () => {
  it('lets any run until its game master says otherwise, and writes nothing for that', () => {
    expect(writeExtensionRules(OPEN_EXTENSION_RULES)).toBe('');
    expect([undefined, '', 5].map(readExtensionRules)).toEqual(Array(3).fill(OPEN_EXTENSION_RULES));
    expect(mayUseExtension(OPEN_EXTENSION_RULES, 'a')).toBe(true);
  });

  it('goes by what was written, and lets none run by rules it cannot read', () => {
    const listed = readExtensionRules(writeExtensionRules({ mode: 'listed', listed: ['a'] }));
    expect([mayUseExtension(listed, 'a'), mayUseExtension(listed, 'b')]).toEqual([true, false]);
    for (const torn of ['{', '{"mode":"some-later-mode"}', 'null']) {
      expect(mayUseExtension(readExtensionRules(torn), 'a')).toBe(false);
    }
  });
});

describe('how much an extension may change in a while', () => {
  it('is so much a minute and no more, counted from each', () => {
    const count = new ChangeCount();
    for (let at = 0; at < MOST_CHANGES; at++) expect(count.take(at)).toBe(true);
    expect(count.take(MOST_CHANGES)).toBe(false);
    expect(count.take(CHANGES_WINDOW_MS)).toBe(true);
    expect(count.take(CHANGES_WINDOW_MS)).toBe(false);
  });
});
