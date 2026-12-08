import { writeLetterDetail } from '@axe/domain/media/cut-in-letter-detail';
import {
  glyphShiftOver,
  letterGlyphAt,
  SCRAMBLE_STEP_MS,
  scrambledLetter,
  scrambleSeedOf,
} from '@axe/domain/media/cut-in-letter-glyph';
import { type LetterRun, lettersOf, letterSpecOf } from '@axe/domain/media/cut-in-letter-motion';

const WORDS = 'ACCESS 許可';
const SEED = scrambleSeedOf(WORDS);

/** A decoding layer's letters with the timing and finer settings given. */
function decoding(stagger: number, duration: number, detail = {}, count = 9): LetterRun {
  const spec = letterSpecOf({
    letterMotion: 'decode',
    letterStaggerMs: stagger,
    letterDurationMs: duration,
    letterDetail: writeLetterDetail('', detail),
  });
  return { spec, count, sizePx: 100, onScreenMs: 3000 };
}

/** The glyph each letter of the words shows at a moment. */
function glyphsAt(run: LetterRun, words: string, sinceMs: number): string[] {
  return lettersOf(words)
    .flat()
    .map((letter) => letterGlyphAt(run, scrambleSeedOf(words), letter.rank, letter.text, sinceMs));
}

describe('the glyphs of decoding letters', () => {
  it('shows every letter but the space scrambled from the first, each settling on its own letter in its turn', () => {
    const run = decoding(80, 400);

    const first = glyphsAt(run, WORDS, 0);
    expect(first[6]).toBe(' ');
    for (const [index, letter] of [...'ACCESS 許可'].entries()) {
      if (index !== 6) expect(first[index], letter).not.toBe(letter);
    }

    expect(glyphsAt(run, WORDS, 399)[0]).not.toBe('A');
    expect(glyphsAt(run, WORDS, 400)[0]).toBe('A');
    expect(glyphsAt(run, WORDS, 799)[5]).not.toBe('S');
    expect(glyphsAt(run, WORDS, 800)[5]).toBe('S');
    expect(glyphsAt(run, WORDS, 959)[7]).not.toBe('許');
    expect(glyphsAt(run, WORDS, 960)[7]).toBe('許');
    expect(glyphsAt(run, WORDS, 1039)[8]).not.toBe('可');
    expect(glyphsAt(run, WORDS, 1040).join('')).toBe(WORDS);
  });

  it('draws Latin from Latin letters, figures and signs, kana and kanji from katakana, Hangul from Hangul, and the rest from signs', () => {
    const glyphs = (letter: string) =>
      Array.from({ length: 40 }, (_, step) => scrambledLetter(letter, SEED, 3, step)).join('');

    expect(glyphs('A')).toMatch(/^[A-Za-z0-9#$%&*+=?@<>/\\|^~]+$/);
    expect(glyphs('7')).toMatch(/^[A-Za-z0-9#$%&*+=?@<>/\\|^~]+$/);
    expect(glyphs('許')).toMatch(/^\p{Script=Katakana}+$/u);
    expect(glyphs('か')).toMatch(/^\p{Script=Katakana}+$/u);
    expect(glyphs('접')).toMatch(/^\p{Script=Hangul}+$/u);
    expect(glyphs('★')).toMatch(/^[#$%&*+=?@<>/\\|^~※◆◇○●□■△▲▽▼☆★]+$/u);
    expect(glyphs('👍🏽')).toMatch(/^[#$%&*+=?@<>/\\|^~※◆◇○●□■△▲▽▼☆★]+$/u);
    expect(scrambledLetter(' ', SEED, 3, 5)).toBe(' ');
    expect(scrambledLetter('　', SEED, 3, 5)).toBe('　');
  });

  it('never shows a letter as itself while it is scrambled', () => {
    for (const letter of ['A', 'ア', '가', '#']) {
      for (let step = 0; step < 300; step++) expect(scrambledLetter(letter, SEED, 0, step)).not.toBe(letter);
    }
  });

  it('turns a glyph over each step of the clock and holds it within a step, the same anywhere', () => {
    const run = decoding(0, 3000);
    const glyph = (sinceMs: number) => letterGlyphAt(run, SEED, 0, 'A', sinceMs);

    expect(glyph(SCRAMBLE_STEP_MS)).toBe(glyph(SCRAMBLE_STEP_MS * 2 - 1));
    const turned = Array.from({ length: 20 }, (_, step) => glyph(step * SCRAMBLE_STEP_MS));
    expect(new Set(turned).size).toBeGreaterThan(10);
    expect(Array.from({ length: 20 }, (_, step) => glyph(step * SCRAMBLE_STEP_MS))).toEqual(turned);
  });

  it('scrambles other words into other glyphs, seeded by the words as written', () => {
    const run = decoding(0, 3000, {}, 1);
    const glyphs = (seed: number) =>
      Array.from({ length: 10 }, (_, step) => letterGlyphAt(run, seed, 0, 'A', step * SCRAMBLE_STEP_MS)).join('');

    expect(glyphs(scrambleSeedOf('A{elapsed}'))).not.toBe(glyphs(scrambleSeedOf('A{time}')));
    expect(scrambleSeedOf('A{elapsed}')).toBe(scrambleSeedOf('A{elapsed}'));
  });

  it('turns each letter back to scrambled glyphs before it goes when it goes back the way it came', () => {
    const run = decoding(60, 400, { exit: 'back', exitMs: 300 }, 1);

    expect(letterGlyphAt(run, SEED, 0, 'A', 2699)).toBe('A');
    expect(letterGlyphAt(run, SEED, 0, 'A', 2700)).not.toBe('A');
    expect(letterGlyphAt(run, SEED, 0, 'A', 2999)).not.toBe('A');
  });

  it('leaves the letters of every other motion as they are', () => {
    for (const motion of ['', 'type', 'fade', 'pop', 'slide', 'wave', 'shake', 'custom']) {
      const spec = letterSpecOf({ letterMotion: motion, letterStaggerMs: 0, letterDurationMs: 0, letterDetail: '' });
      const run = { spec, count: 1, sizePx: 100, onScreenMs: 3000 };
      expect(letterGlyphAt(run, SEED, 0, 'A', 0), motion).toBe('A');
    }
  });

  it('turns to nothing random', () => {
    const random = vi.spyOn(Math, 'random');
    const run = decoding(60, 400, { exit: 'back' });
    for (let at = 0; at < 3000; at += 37) glyphsAt(run, WORDS, at);

    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
  });

  it('sets a glyph over its letter centred where it fits, and from the start of the letter where it is wider', () => {
    expect(glyphShiftOver(40, 10)).toBe(0);
    expect(glyphShiftOver(40, 40)).toBe(0);
    expect(glyphShiftOver(10, 40)).toBe(15);
  });
});
