import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

interface Found {
  file: string;
  mark: string;
}

/**
 * The rule the default build is checked by (scripts/check-experimental-voice.mjs): a build that
 * carries any word only the voice features put into it carries them, wherever in its code or text
 * the word turns up.
 */
describe('finding the experimental voice features in a build', () => {
  let marksIn: (dir: string) => Found[];
  let voiceMarks: string[];
  let dir: string;

  beforeAll(async () => {
    const module = (await import(
      /* @vite-ignore */ pathToFileURL(resolve('scripts/check-experimental-voice.mjs')).href
    )) as { marksIn: typeof marksIn; VOICE_MARKS: string[] };
    marksIn = module.marksIn;
    voiceMarks = module.VOICE_MARKS;
  });

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'axe-voice-marks-'));
    mkdirSync(join(dir, 'assets/i18n'), { recursive: true });
    writeFileSync(join(dir, 'index.html'), '<!doctype html><app-root></app-root>');
    writeFileSync(join(dir, 'main-ABC.js'), 'console.log("table");');
    writeFileSync(join(dir, 'assets/i18n/ja.json'), '{"chat":"チャット"}');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('finds nothing in a build without them', () => {
    expect(marksIn(dir)).toEqual([]);
  });

  it('finds each mark in a chunk, a page or a text file, and names the file', () => {
    for (const [i, mark] of voiceMarks.entries()) {
      writeFileSync(join(dir, `chunk-${i}.js`), `const a = ${JSON.stringify(mark)};`);
    }
    writeFileSync(join(dir, 'assets/i18n/en.json'), `{"x":"${voiceMarks[0]}"}`);

    const found = marksIn(dir);

    expect(found.map((f) => f.mark).sort()).toEqual([...voiceMarks, voiceMarks[0]].sort());
    expect(found).toContainEqual({ file: 'assets/i18n/en.json', mark: voiceMarks[0] });
  });

  it('leaves out files that carry no code or text', () => {
    writeFileSync(join(dir, 'picture.png'), voiceMarks[0]);
    writeFileSync(join(dir, 'axe_1.0.0.zip'), voiceMarks[0]);

    expect(marksIn(dir)).toEqual([]);
  });
});
