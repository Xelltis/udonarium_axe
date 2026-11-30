import { shortcutProbesOf } from '@axe/domain/ui/keyboard-shortcuts';
import { FeatureSearchKeyContext, featureSearchKeyDown } from '@axe/features/feature-guide/feature-search-shortcut';

describe('the keys the search for a feature answers', () => {
  const context: FeatureSearchKeyContext = { mod: false, alt: false, shift: false, composing: false, searching: false };

  it('brings the search out and puts it away with ctrl and K, whichever case the board types', () => {
    expect(featureSearchKeyDown('k', { ...context, mod: true })).toBe('toggle');
    expect(featureSearchKeyDown('K', { ...context, mod: true, searching: true })).toBe('toggle');
  });

  it('leaves K alone without ctrl, and with another key held beside it', () => {
    expect(featureSearchKeyDown('k', context)).toBeNull();
    expect(featureSearchKeyDown('k', { ...context, mod: true, shift: true })).toBeNull();
    expect(featureSearchKeyDown('k', { ...context, mod: true, alt: true })).toBeNull();
  });

  it('puts the search away with escape, and only while it is out', () => {
    expect(featureSearchKeyDown('Escape', { ...context, searching: true })).toBe('close');
    expect(featureSearchKeyDown('Escape', context)).toBeNull();
  });

  it('stays out of the way of a word being composed', () => {
    expect(featureSearchKeyDown('k', { ...context, mod: true, composing: true })).toBeNull();
    expect(featureSearchKeyDown('Escape', { ...context, searching: true, composing: true })).toBeNull();
  });
});

describe('the search’s line on the list of keys', () => {
  const lines = shortcutProbesOf('global').filter((line) => line.id === 'featureSearch');

  it('is on the list', () => {
    expect(lines).toHaveLength(1);
  });

  for (const { id, probe } of lines) {
    it(`answers ${id} as listed`, () => {
      const context = { mod: !!probe.ctrl, alt: !!probe.alt, shift: !!probe.shift, composing: false, searching: false };
      expect(featureSearchKeyDown(probe.key ?? '', context)).toBe(probe.command);
    });
  }
});
