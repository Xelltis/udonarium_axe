import { readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';

function sourcesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = posix.join(dir, entry.name);
    if (entry.isDirectory()) return sourcesUnder(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

/** A speaker's first colour or bubble read by its place, which leaves out the one the speaker chose to speak in. */
const FIRST_OF_THREE =
  /chat(?:Color|Bubble)Of\([^;\n]*, 0\)|chat(?:ColorCode|BubbleLight|BubbleDark)(?:\?\.)?\[0\]|colorIndex: 0\b/;

/** What reads the first of the three all the same, each with why it says no line. */
const NOT_SPOKEN: Record<string, string> = {
  'src/app/application/chat/character-macro.service.ts': 'falls back to it for a piece with fewer than three',
  'src/app/domain/hotbar/hotbar-payload.ts': 'writes 0 for the one the piece speaks in',
  'src/app/features/dice/my-dice-setting/my-dice-setting.component.ts': 'offers it for the dice of the reader',
  'src/app/features/tabletop/vision-volume/table-vision-volume-overlay.component.ts': 'tells one seat from another',
};

describe('the colour a line is said in', () => {
  it('is the one its speaker chose to speak in, read through `chatInkOf` or `ChatColorSlotService` wherever it is said', () => {
    const reading = sourcesUnder('src/app')
      .filter((path) => !path.startsWith('src/app/testing/'))
      .filter((path) => FIRST_OF_THREE.test(readFileSync(path, 'utf8')))
      .sort();

    expect(reading).toEqual(Object.keys(NOT_SPOKEN).sort());
  });
});
