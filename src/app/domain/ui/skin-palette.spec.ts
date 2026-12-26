import {
  ACCENT_SOLID_CONTRAST,
  accentSolidTokens,
  MAX_LIFT,
  MAX_SPREAD,
  MIN_SPREAD,
  panelTone,
  skinContrast,
  skinTokens,
} from '@axe/domain/ui/skin-palette';

/** How well white reads on one of a skin's colours. */
function whiteOn(tokens: Readonly<Record<string, string>>, ground: string): number {
  return skinContrast({ ...tokens, white: '#ffffff' }, 'white', ground);
}

const PLAIN = { hue: 82, chroma: 14, accentHue: 160, accentChroma: 30 };

describe('the colours a skin recipe makes', () => {
  it('sets every custom property the stylesheet reads', () => {
    const tokens = skinTokens(PLAIN, 'light');

    for (const name of [
      '--ui-bg',
      '--ui-surface',
      '--ui-elevated',
      '--ui-panel-bg',
      '--ui-panel-border',
      '--ui-titlebar-bg',
      '--ui-menu-bg',
      '--ui-text',
      '--ui-text-muted',
      '--ui-text-dim',
      '--ui-accent',
      '--ui-quote-bg',
      '--ui-danger',
      '--ui-success',
      '--ui-warning',
      '--ui-suit-black',
      '--ui-input-bg',
      '--ui-shadow-lg',
    ]) {
      expect(tokens[name]).toBeTruthy();
    }
  });

  it('keeps a warning readable on the panel it is written on, light or dark', () => {
    for (const mode of ['light', 'dark'] as const) {
      const tokens = skinTokens(PLAIN, mode);

      expect(skinContrast(tokens, '--ui-warning', '--ui-elevated')).toBeGreaterThan(4);
      expect(skinContrast(tokens, '--ui-danger', '--ui-elevated')).toBeGreaterThan(4);
    }
  });

  it('lays the panel over the ground rather than beside it', () => {
    const tokens = skinTokens(PLAIN, 'light');

    expect(panelTone(tokens)).toBeGreaterThan(88);
    expect(skinContrast(tokens, '--ui-elevated', '--ui-bg')).toBeGreaterThan(1.2);
  });

  it('puts the ground under the panel on the dark ladder', () => {
    const light = panelTone(skinTokens(PLAIN, 'light'));
    const dark = panelTone(skinTokens(PLAIN, 'dark'));

    expect(dark).toBeLessThan(light);
  });

  it('makes a grey where the recipe asks for no colour', () => {
    const tokens = skinTokens({ hue: 0, chroma: 0, accentHue: 0, accentChroma: 0 }, 'light');
    const ground = tokens['--ui-bg'];

    expect(ground.slice(1, 3)).toBe(ground.slice(3, 5));
    expect(ground.slice(3, 5)).toBe(ground.slice(5, 7));
  });

  it('moves the surfaces together when it is lifted, and leaves the ink', () => {
    const flat = skinTokens(PLAIN, 'light');
    const lifted = skinTokens({ ...PLAIN, lift: MAX_LIFT }, 'light');

    expect(panelTone(lifted)).toBeGreaterThan(panelTone(flat));
    expect(lifted['--ui-text']).toBe(flat['--ui-text']);
  });

  it('reads a lift it could not honour as the furthest it may go', () => {
    const asked = skinTokens({ ...PLAIN, lift: 999 }, 'light');
    const allowed = skinTokens({ ...PLAIN, lift: MAX_LIFT }, 'light');

    expect(asked['--ui-bg']).toBe(allowed['--ui-bg']);
  });

  it('drops the ground away from the panels when it is spread, and leaves the panels', () => {
    const flat = skinTokens(PLAIN, 'light');
    const floating = skinTokens({ ...PLAIN, spread: MAX_SPREAD }, 'light');

    expect(skinContrast(floating, '--ui-elevated', '--ui-bg')).toBeGreaterThan(
      skinContrast(flat, '--ui-elevated', '--ui-bg')
    );
    expect(floating['--ui-elevated']).toBe(flat['--ui-elevated']);
  });

  it('carries body text on the ground for every pair the two knobs can reach', () => {
    // Brightness and ground drop are clamped one at a time but add up, so the corners of the
    // grid are where a readable ground stops being guaranteed.
    for (const mode of ['light', 'dark'] as const) {
      for (const hue of [0, 90, 180, 270]) {
        for (const chroma of [0, 20, 40]) {
          for (const lift of [-MAX_LIFT, -4, 0, 4, MAX_LIFT]) {
            for (const spread of [MIN_SPREAD, -8, 0, 6, MAX_SPREAD]) {
              const tokens = skinTokens({ hue, chroma, accentHue: hue, accentChroma: 50, lift, spread }, mode);
              const ratio = skinContrast(tokens, '--ui-text', '--ui-bg');
              expect(`${mode} h${hue} c${chroma} lift${lift} spread${spread}: ${ratio >= 4.5}`).toBe(
                `${mode} h${hue} c${chroma} lift${lift} spread${spread}: true`
              );
            }
          }
        }
      }
    }
  });

  it('still carries body text on a ground spread as far as it goes', () => {
    for (const mode of ['light', 'dark'] as const) {
      const tokens = skinTokens({ ...PLAIN, spread: MAX_SPREAD }, mode);
      expect(skinContrast(tokens, '--ui-text', '--ui-bg')).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('lifts the ground above the panels when the spread is turned the other way', () => {
    const flat = skinTokens(PLAIN, 'light');
    const page = skinTokens({ ...PLAIN, spread: MIN_SPREAD }, 'light');

    expect(panelTone({ '--ui-elevated': page['--ui-bg'] })).toBeGreaterThan(
      panelTone({ '--ui-elevated': flat['--ui-bg'] })
    );
    expect(page['--ui-elevated']).toBe(flat['--ui-elevated']);
  });

  it('gives the titlebar its own colour where a skin asks for one', () => {
    const shared = skinTokens(PLAIN, 'light');
    const green = skinTokens({ ...PLAIN, titlebarHue: 150, titlebarChroma: 26 }, 'light');

    expect(green['--ui-titlebar-bg']).not.toBe(shared['--ui-titlebar-bg']);
    expect(green['--ui-elevated']).toBe(shared['--ui-elevated']);
  });

  it('draws the text in its own hue where the skin asks for one', () => {
    const shared = skinTokens(PLAIN, 'light');
    const maroon = skinTokens({ ...PLAIN, textHue: 38, textChroma: 45 }, 'light');

    expect(maroon['--ui-text']).not.toBe(shared['--ui-text']);
    expect(maroon['--ui-elevated']).toBe(shared['--ui-elevated']);
  });

  it('sets the surfaces further apart when it is asked for high contrast', () => {
    const normal = skinTokens(PLAIN, 'light');
    const high = skinTokens({ ...PLAIN, contrast: 'high' }, 'light');

    expect(skinContrast(high, '--ui-text', '--ui-elevated')).toBeGreaterThan(
      skinContrast(normal, '--ui-text', '--ui-elevated')
    );
  });

  it('keeps the black suits black on a light skin and lights them on a dark one', () => {
    expect(skinTokens(PLAIN, 'light')['--ui-suit-black']).toBe('#000000');
    expect(skinTokens(PLAIN, 'dark')['--ui-suit-black']).not.toBe('#000000');
  });
});

describe('what a skin has to be readable enough for', () => {
  const READING = 4.5;

  for (const mode of ['light', 'dark'] as const) {
    it(`carries body text, links and warnings over its own panel on the ${mode} ladder`, () => {
      const tokens = skinTokens(PLAIN, mode);

      expect(skinContrast(tokens, '--ui-text', '--ui-elevated')).toBeGreaterThanOrEqual(READING);
      expect(skinContrast(tokens, '--ui-text-muted', '--ui-elevated')).toBeGreaterThanOrEqual(READING);
      expect(skinContrast(tokens, '--ui-text-dim', '--ui-elevated')).toBeGreaterThanOrEqual(READING);
      expect(skinContrast(tokens, '--ui-accent', '--ui-elevated')).toBeGreaterThanOrEqual(READING);
      expect(skinContrast(tokens, '--ui-danger', '--ui-elevated')).toBeGreaterThanOrEqual(READING);
    });
  }

  it('writes on a panel and on the cards in it in colours that read, however far apart and how bright the knobs set them', () => {
    const inks = ['text-muted', 'text-dim', 'accent', 'accent-hover', 'danger', 'danger-hover', 'success', 'warning'];
    const unread: string[] = [];
    for (const mode of ['light', 'dark'] as const) {
      for (const contrast of ['normal', 'high'] as const) {
        for (const spread of [MIN_SPREAD, 0, MAX_SPREAD]) {
          for (const lift of [-MAX_LIFT, 0, MAX_LIFT]) {
            for (const hue of [0, 82, 164, 246, 328]) {
              const tokens = skinTokens(
                { hue, chroma: 14, accentHue: hue, accentChroma: 45, contrast, spread, lift },
                mode
              );
              for (const ink of inks) {
                for (const ground of ['elevated', 'surface']) {
                  const ratio = skinContrast(tokens, `--ui-${ink}`, `--ui-${ground}`);
                  if (ratio < READING)
                    unread.push(`${mode} ${contrast} s${spread} l${lift} h${hue} ${ink} on ${ground}: ${ratio}`);
                }
              }
            }
          }
        }
      }
    }

    expect(unread).toEqual([]);
  });

  it('answers nothing for a colour it was never given', () => {
    expect(skinContrast(skinTokens(PLAIN, 'light'), '--ui-text', '--ui-nothing')).toBe(0);
  });
});

describe('the accent a button is filled with', () => {
  it('carries white lettering, at rest and under the pointer, for every accent the knobs can reach', () => {
    const unread: string[] = [];
    for (const mode of ['light', 'dark'] as const) {
      for (const contrast of ['normal', 'high'] as const) {
        for (let accentHue = 0; accentHue < 360; accentHue += 15) {
          for (const accentChroma of [0, 15, 30, 45, 60]) {
            const tokens = skinTokens({ hue: 82, chroma: 14, accentHue, accentChroma, contrast }, mode);
            for (const ground of ['--ui-accent-solid', '--ui-accent-solid-hover']) {
              if (whiteOn(tokens, ground) < ACCENT_SOLID_CONTRAST) {
                unread.push(`${mode} ${contrast} h${accentHue} c${accentChroma} ${ground} ${tokens[ground]}`);
              }
            }
          }
        }
      }
    }

    expect(unread).toEqual([]);
  });

  it('is the accent itself where white reads on it already, as on a light skin', () => {
    const tokens = skinTokens(PLAIN, 'light');

    expect(tokens['--ui-accent-solid']).toBe(tokens['--ui-accent']);
  });

  it('is deeper than the accent on a dark skin, where the accent is light enough to be read as text', () => {
    const tokens = skinTokens(PLAIN, 'dark');

    expect(whiteOn(tokens, '--ui-accent')).toBeLessThan(ACCENT_SOLID_CONTRAST);
    expect(whiteOn(tokens, '--ui-accent-solid')).toBeGreaterThanOrEqual(ACCENT_SOLID_CONTRAST);
  });

  it('goes deeper under the pointer, never lighter, on either ladder', () => {
    for (const mode of ['light', 'dark'] as const) {
      const tokens = skinTokens(PLAIN, mode);

      expect(whiteOn(tokens, '--ui-accent-solid-hover')).toBeGreaterThan(whiteOn(tokens, '--ui-accent-solid'));
    }
  });

  it('keeps the hue of the accent it is made from', () => {
    const fromGreen = accentSolidTokens('#e8f0a0');
    const [red, green, blue] = [1, 3, 5].map((at) => parseInt(fromGreen['--ui-accent-solid'].slice(at, at + 2), 16));

    expect(green).toBeGreaterThan(red);
    expect(red).toBeGreaterThan(blue);
  });

  it('makes nothing of an accent that is not a plain colour', () => {
    expect(accentSolidTokens('rgba(0, 0, 0, 0.5)')).toEqual({});
    expect(accentSolidTokens('')).toEqual({});
  });
});
