import { TOKEN_ALIASES } from '@axe/domain/ui/skin-alias';
import { STANDARD_TOKENS } from '@axe/domain/ui/skin-standard';
import { colourOver, contrast } from '@axe/testing/colour-contrast';
import { readGlobalStyles } from '@axe/testing/global-styles';

/** The colours a skin recipe mixes, which the standard skin sets by hand instead. */
function tokensDeclaredIn(block: string): Set<string> {
  return new Set([...block.matchAll(/(--ui-[a-z-]+)\s*:/g)].map((match) => match[1]));
}

describe('the standard skin, which is what a room wears until it is given another', () => {
  const css = readGlobalStyles();

  /**
   * A colour a utility class can reach for has to be set wherever a room may be standing.
   *
   * The recipes mix every one of them, so a token added there and nowhere else works on every
   * skin but the one a room starts in, where the class falls back to whatever it inherits.
   */
  it('sets every colour the stylesheet gives a utility class a name for', () => {
    const named = Object.keys(TOKEN_ALIASES).filter((token) => !token.startsWith('--ui-shadow'));

    for (const mode of ['light', 'dark'] as const) {
      for (const token of named) {
        expect(STANDARD_TOKENS[mode][token], `${token} on the standard ${mode} skin`).toBeTruthy();
      }
    }
  });

  /**
   * The faintest text is what the notes under the fields are written in, small as they are, and the
   * accent is what a tab picked is written in on a tint of itself. Each reads on whatever a panel
   * is made of, as do the colours that tell of danger, of a warning and of success, the panel's title
   * in the title bar's muted colour, and the tab picked on the bar.
   */
  it('keeps every text it writes readable on both ladders', () => {
    const inks = ['--ui-text', '--ui-text-muted', '--ui-text-dim', '--ui-danger', '--ui-success', '--ui-warning'];
    for (const mode of ['light', 'dark'] as const) {
      const tokens = STANDARD_TOKENS[mode];
      const ground = colourOver(tokens['--ui-bg'], [0, 0, 0]);
      const panel = colourOver(tokens['--ui-panel-bg'], ground);
      const titlebar = colourOver(tokens['--ui-titlebar-bg'], ground);

      for (const [name, under] of Object.entries({
        panel,
        surface: colourOver(tokens['--ui-surface'], ground),
        elevated: colourOver(tokens['--ui-elevated'], ground),
      })) {
        for (const ink of inks) {
          expect(contrast(colourOver(tokens[ink], under), under), `${ink} on ${name}, ${mode}`).toBeGreaterThanOrEqual(
            4.5
          );
        }
      }
      const tint = colourOver(tokens['--ui-accent-bg'], panel);
      for (const ink of [...inks, '--ui-accent']) {
        expect(
          contrast(colourOver(tokens[ink], tint), tint),
          `${ink} on the accent’s tint, ${mode}`
        ).toBeGreaterThanOrEqual(4.5);
      }
      expect(
        contrast(colourOver(tokens['--ui-titlebar-muted'], titlebar), titlebar),
        `panel titles, ${mode}`
      ).toBeGreaterThanOrEqual(4.5);
      const picked = colourOver(tokens['--ui-accent-bg'], titlebar);
      expect(
        contrast(colourOver(tokens['--ui-titlebar-text'], picked), picked),
        `tab picked on the bar, ${mode}`
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  /** Asked for as the system has it instead, an empty box to tick stands black on a light panel. */
  it('has what the browser draws itself go by the theme on the page', () => {
    for (const mode of ['light', 'dark'] as const) {
      expect(css).toMatch(new RegExp(`:root\\.theme-${mode}\\s*\\{\\s*color-scheme:\\s*${mode};`));
    }
    expect(css.match(/color-scheme:/g)).toHaveLength(3);
  });

  it('sets them in the stylesheet as well, which is what a page wears before any skin is chosen', () => {
    const named = Object.keys(TOKEN_ALIASES).filter((token) => !token.startsWith('--ui-shadow'));
    const declared = tokensDeclaredIn(css);

    for (const token of named) {
      expect(declared.has(token), `${token} in styles.css`).toBe(true);
    }
  });
});
