import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Every source file and template of the app, specs left out. */
function sourcesIn(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return sourcesIn(path);
    return (path.endsWith('.ts') || path.endsWith('.html')) && !path.endsWith('.spec.ts') ? [path] : [];
  });
}

/** How a place that shows a card's back picture lays the words over it, or why it lays none. */
type BackPlace =
  | { readonly words: 'component'; readonly template: string }
  | { readonly words: 'page picture' }
  | { readonly words: 'chooser'; readonly method: string }
  | { readonly words: 'none'; readonly why: string };

const PICKER = 'A button that changes the back picture, which shows the picture itself rather than the card.';

/**
 * Every file that reads a card's back picture, and how the words over the back reach the screen: through
 * `card-face-text` (alone or inside `card-face-preview`), whose words `Card.wordsShownOn` picks; through the
 * picture the table's card part takes of itself with those words, which the canvas draws in place of the
 * card's own; through the places that show the picture a method of it picks, each of which lays them
 * through `card-face-text`; or not at all, with why.
 */
const BACK_PLACES: Readonly<Record<string, BackPlace>> = {
  'src/app/features/card/card/card.component.ts': {
    words: 'component',
    template: 'src/app/features/card/card/card.component.html',
  },
  'src/app/application/tabletop/piece-drawings/card-drawings.ts': { words: 'page picture' },
  'src/app/application/card/card-game.service.ts': { words: 'chooser', method: 'shownFaceOf' },
  'src/app/features/inventory/overview-panel/overview-panel.component.ts': {
    words: 'component',
    template: 'src/app/features/inventory/overview-panel/overview-panel.component.html',
  },
  'src/app/features/card/card-stack-card-list/card-stack-card-list.component.html': {
    words: 'component',
    template: 'src/app/features/card/card-stack-card-list/card-stack-card-list.component.html',
  },
  'src/app/features/character/game-character-sheet/sheet-card-form.component.html': { words: 'none', why: PICKER },
};

/**
 * The files that read the back picture of a card, as opposed to a coin's or the definition itself: by
 * name, or as the picture of the side it lies on (`laidImage`), which is the back while it lies face down.
 */
function cardBackReaders(): string[] {
  return sourcesIn('src/app')
    .filter((path) => !path.includes('coin') && path !== join('src/app/domain/card/card.ts'))
    .filter((path) => /\b(backImage|laidImage)\b/.test(readFileSync(path, 'utf8')))
    .sort();
}

describe('the places that show the back of a card', () => {
  it('are every one that reads its back picture, so that none is added without the words over the back', () => {
    expect(cardBackReaders()).toEqual(Object.keys(BACK_PLACES).sort());
  });

  it('lay the words over the back through the part that asks the card which words to draw', () => {
    for (const [path, place] of Object.entries(BACK_PLACES)) {
      if (place.words === 'component') {
        expect(existsSync(place.template), path).toBe(true);
        expect(readFileSync(place.template, 'utf8'), path).toMatch(/<card-face-(text|preview)\b/);
      }
      if (place.words === 'page picture') {
        expect(readFileSync(path, 'utf8'), path).toMatch(/pagePictureSized\(pictures, card\.identifier\)\s*\?\?/);
      }
    }
  });

  it('lay the words over the picture a method picks wherever that picture is shown', () => {
    for (const [path, place] of Object.entries(BACK_PLACES)) {
      if (place.words !== 'chooser') continue;
      const callers = sourcesIn('src/app').filter(
        (source) =>
          source !== path &&
          source.endsWith('.ts') &&
          new RegExp(`\\.${place.method}\\(`).test(readFileSync(source, 'utf8'))
      );
      expect(callers.length, path).toBeGreaterThan(0);
      for (const caller of callers) {
        const template = caller.replace(/\.ts$/, '.html');
        expect(existsSync(template), caller).toBe(true);
        expect(readFileSync(template, 'utf8'), caller).toMatch(/<card-face-(text|preview)\b/);
      }
    }
  });
});
