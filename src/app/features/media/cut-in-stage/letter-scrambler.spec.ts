import { writeLetterDetail } from '@axe/domain/media/cut-in-letter-detail';
import { letterGlyphAt, scrambleSeedOf } from '@axe/domain/media/cut-in-letter-glyph';
import { letterSpecOf } from '@axe/domain/media/cut-in-letter-motion';
import {
  type FrameRequests,
  LetterScrambler,
  type ScrambleTarget,
} from '@axe/features/media/cut-in-stage/letter-scrambler';

const WORDS = 'AB C';

/** Frames asked for, called only when the test says a frame is drawn. */
function heldFrames(): FrameRequests & { asked: () => number; draw: () => void } {
  let waiting: (() => void) | null = null;
  let asked = 0;
  return {
    request: (callback) => {
      waiting = callback;
      asked++;
      return asked;
    },
    cancel: () => (waiting = null),
    asked: () => asked,
    draw: () => {
      const callback = waiting;
      waiting = null;
      callback?.();
    },
  };
}

/** A decoding layer's letters as the stage draws them: each its own letter, with a glyph over it. */
function targetOf(detail = {}, startMs = 100): ScrambleTarget {
  const letters = [...WORDS].map((text, rank) => {
    const letter = document.createElement('span');
    letter.dataset['letterRank'] = String(rank);
    const own = document.createElement('span');
    own.textContent = text;
    const over = document.createElement('span');
    letter.append(own, over);
    return letter;
  });
  const spec = letterSpecOf({
    letterMotion: 'decode',
    letterStaggerMs: 100,
    letterDurationMs: 400,
    letterDetail: writeLetterDetail('', detail),
  });
  return { run: { spec, count: 4, sizePx: 40, onScreenMs: 2000 }, seed: scrambleSeedOf(WORDS), startMs, letters };
}

function shown(target: ScrambleTarget): string[] {
  return target.letters.map((letter) => letter.lastElementChild!.textContent || letter.firstElementChild!.textContent!);
}

describe('LetterScrambler', () => {
  it('writes each letter’s glyph over it at a moment, hiding its own letter only while scrambled', () => {
    const target = targetOf();
    const scrambler = new LetterScrambler(heldFrames());

    scrambler.paint(target, 100 + 450);

    const wanted = [...WORDS].map((text, rank) => letterGlyphAt(target.run, target.seed, rank, text, 450));
    expect(shown(target)).toEqual(wanted);
    expect(wanted[0]).toBe('A');
    expect(target.letters[0].lastElementChild!.textContent).toBe('');
    expect((target.letters[0].firstElementChild as HTMLElement).style.opacity).toBe('');
    expect(target.letters[1].lastElementChild!.textContent).not.toBe('');
    expect((target.letters[1].firstElementChild as HTMLElement).style.opacity).toBe('0');
    expect(target.letters[2].lastElementChild!.textContent).toBe('');
  });

  it('shows the letters themselves where there is no moment to show', () => {
    const target = targetOf();
    const scrambler = new LetterScrambler(heldFrames());
    scrambler.paint(target, 100);

    scrambler.paint(target, null);

    expect(shown(target)).toEqual([...WORDS]);
    expect(target.letters.every((letter) => (letter.firstElementChild as HTMLElement).style.opacity === '')).toBe(true);
  });

  it('follows the moment it reads a frame at a time, writing a letter only where its glyph has changed', () => {
    const frames = heldFrames();
    const target = targetOf();
    const scrambler = new LetterScrambler(frames);
    let sceneMs = 100;
    scrambler.follow(target, () => sceneMs, false);
    const written = target.letters.map((letter) => letter.lastElementChild!.firstChild);
    expect(written.filter((glyph) => glyph !== null)).toHaveLength(3);

    sceneMs = 120;
    frames.draw();
    expect(frames.asked()).toBe(2);
    target.letters.forEach((letter, rank) => expect(letter.lastElementChild!.firstChild).toBe(written[rank]));

    sceneMs = 300;
    frames.draw();
    expect(shown(target)).toEqual(
      [...WORDS].map((text, rank) => letterGlyphAt(target.run, target.seed, rank, text, 200))
    );
  });

  it('stops once no letter can show a scrambled glyph again, having written the letters themselves', () => {
    const frames = heldFrames();
    const target = targetOf();
    const scrambler = new LetterScrambler(frames);
    let sceneMs = 100;
    scrambler.follow(target, () => sceneMs, false);

    sceneMs = 100 + 3 * 100 + 400;
    frames.draw();

    expect(shown(target)).toEqual([...WORDS]);
    expect(frames.asked()).toBe(1);
  });

  it('keeps following a looping scene, and a layer whose letters go back to scrambled glyphs until its end', () => {
    const frames = heldFrames();
    const scrambler = new LetterScrambler(frames);
    let sceneMs = 100 + 900;
    scrambler.follow(targetOf(), () => sceneMs, true);
    scrambler.follow(targetOf({ exit: 'back' }), () => sceneMs, false);

    frames.draw();
    expect(frames.asked()).toBe(2);

    scrambler.stop();
    sceneMs = 100 + 2000;
    scrambler.follow(targetOf({ exit: 'back' }), () => sceneMs, false);
    expect(frames.asked()).toBe(2);
  });

  it('shows the letters themselves and stops where the moment can no longer be read', () => {
    const frames = heldFrames();
    const target = targetOf();
    const scrambler = new LetterScrambler(frames);
    let sceneMs: number | null = 100;
    scrambler.follow(target, () => sceneMs, true);

    sceneMs = null;
    frames.draw();

    expect(shown(target)).toEqual([...WORDS]);
    expect(frames.asked()).toBe(1);
  });
});
