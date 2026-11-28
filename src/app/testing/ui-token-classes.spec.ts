import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { readGlobalStyles } from '@axe/testing/global-styles';

/** The sources under the app that are drawn, the specs left out: what a class name can be written in. */
function sourcesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return sourcesUnder(path);
    if (path.endsWith('.spec.ts')) return [];
    return path.endsWith('.html') || path.endsWith('.ts') ? [path] : [];
  });
}

/** The names the stylesheet gives its tokens of one kind, as a class writes them after `-ui`. */
function namedBy(styles: string, kind: string): Set<string> {
  return new Set(
    [...styles.matchAll(new RegExp(`--${kind}-ui(?:-([a-z0-9-]+))?:`, 'g'))].map((match) => match[1] ?? '')
  );
}

/** The utilities that take a colour. */
const COLOUR =
  'text|bg|border(?:-[trblxyse])?|outline|ring(?:-offset)?|inset-ring|fill|stroke|from|via|to|decoration|caret|accent|divide|placeholder';
const CORNER = 'rounded(?:-(?:[trbl]|[tb][lr]|[se]|[se][se]))?';

/** A class that names one of the app's own tokens: the utility, then `-ui`, then the token's name. */
const ASKED = new RegExp(
  `(?<![\\w-])(${COLOUR}|shadow|inset-shadow|${CORNER})-ui(?:-([a-z0-9-]+?))?(?:\\/\\d+)?!?(?![\\w/-])`,
  'g'
);

describe('classes that name one of the app’s own tokens', () => {
  const styles = readGlobalStyles();
  const colours = namedBy(styles, 'color');
  const shadows = namedBy(styles, 'shadow');
  const corners = namedBy(styles, 'radius');
  const sources = sourcesUnder('src/app').map((path) => ({ path, text: readFileSync(path, 'utf8') }));

  /** Whether the stylesheet has a token for what a class asks for, which is what makes the class draw anything. */
  function isNamed(utility: string, name: string): boolean {
    if (utility.startsWith('rounded')) return corners.has(name);
    if (utility.endsWith('shadow')) return shadows.has(name) || colours.has(name);
    return name !== '' && colours.has(name);
  }

  it('reads the tokens the stylesheet names', () => {
    expect(colours.has('border-panel') && colours.has('accent-solid')).toBe(true);
    expect(shadows.has('md')).toBe(true);
    expect(corners.has('') && corners.has('lg')).toBe(true);
  });

  /**
   * A class naming a token the stylesheet does not have draws nothing and says nothing: the border
   * falls back to the colour of the text, the ground to none. Written that way, a button was lettered
   * in the body text colour on the accent, and the panels of a whole feature drew their borders dark.
   */
  it('name only tokens the stylesheet has, so none of them draws nothing without a word', () => {
    const unknown = sources.flatMap(({ path, text }) =>
      [...text.matchAll(ASKED)]
        .filter((match) => !isNamed(match[1], match[2] ?? ''))
        .map((match) => `${path}: ${match[0]}`)
    );

    expect(unknown).toEqual([]);
  });

  describe('the reading of a class', () => {
    const asked = (text: string) => [...text.matchAll(ASKED)].map((match) => [match[1], match[2] ?? '']);

    it('takes the utility and the token apart, under a condition and with an opacity or not', () => {
      expect(asked('hover:border-ui-border-panel/60!')).toEqual([['border', 'border-panel']]);
      expect(asked('class="rounded-ui rounded-t-ui-lg shadow-ui-md"')).toEqual([
        ['rounded', ''],
        ['rounded-t', 'lg'],
        ['shadow', 'md'],
      ]);
    });

    it('passes over a custom property, an element and a key that only look like one', () => {
      expect(
        asked('shadow-[0_0_0_2px_var(--ui-accent-glow)] <ui-panel> data-testid="ui-panel" \'ui-widgets\'')
      ).toEqual([]);
      expect(asked('border-(--ui-quote-border)')).toEqual([]);
    });

    it('knows a token from a name the stylesheet never gave one', () => {
      expect(isNamed('border', 'border-panel')).toBe(true);
      expect(isNamed('border', 'border')).toBe(false);
      expect(isNamed('text', 'on-accent')).toBe(false);
      expect(isNamed('rounded', '')).toBe(true);
      expect(isNamed('shadow', 'md')).toBe(true);
    });
  });
});
