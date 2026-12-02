import { CUT_IN_EASING_NAMES, easingAt } from '@axe/domain/media/cubic-bezier';
import { LETTER_DETAIL_DEFAULTS, writeLetterDetail } from '@axe/domain/media/cut-in-letter-detail';
import {
  drawsByLetter,
  LETTER_AT_REST,
  LETTER_COUNT_MAX,
  letterAtRest,
  letterFrames,
  letterMotionOf,
  letterPoseAt,
  type LetterRun,
  letterScrambledAt,
  letterScramblingEndsMs,
  type LetterSetting,
  letterSettingTakes,
  lettersOf,
  lettersOnByMs,
  lettersOutrunLayer,
  letterSpecOf,
  letterTimingOf,
  letterTurnOf,
} from '@axe/domain/media/cut-in-letter-motion';

/** A layer's letters with the motion, timing and finer settings given, the rest left as they come. */
function runOf(
  fields: { motion?: string; stagger?: number; duration?: number; detail?: Parameters<typeof writeLetterDetail>[1] },
  more: Partial<Omit<LetterRun, 'spec'>> = {}
): LetterRun {
  const spec = letterSpecOf({
    letterMotion: fields.motion ?? '',
    letterStaggerMs: fields.stagger ?? 0,
    letterDurationMs: fields.duration ?? 0,
    letterDetail: writeLetterDetail('', fields.detail ?? {}),
  });
  return { spec, count: 5, sizePx: 100, onScreenMs: 3000, ...more };
}

/** Which letters, by their place in reading order, have come on at a moment. */
function onAt(run: LetterRun, ms: number): number[] {
  return Array.from({ length: run.count }, (_, index) => index).filter(
    (index) => letterPoseAt(run, index, ms).opacity > 0
  );
}

describe('letters coming on one at a time', () => {
  it('reads an empty or unknown motion as none', () => {
    expect(letterMotionOf('pop')).toBe('pop');
    expect(letterMotionOf('custom')).toBe('custom');
    expect(letterMotionOf('decode')).toBe('decode');
    expect(letterMotionOf('')).toBeNull();
    expect(letterMotionOf('from-a-newer-version')).toBeNull();
    expect(letterMotionOf(undefined)).toBeNull();
  });

  it('takes the motion’s own timing for 0, and holds what was set to its bounds', () => {
    expect(letterTimingOf('fade', 0, 0)).toEqual({ staggerMs: 60, durationMs: 400 });
    expect(letterTimingOf('fade', 5000, 9999)).toEqual({ staggerMs: 1000, durationMs: 3000 });
    expect(letterTimingOf('fade', 'x', 10)).toEqual({ staggerMs: 60, durationMs: 50 });
    expect(letterTimingOf('type', 30, 500).durationMs).toBe(0);
    expect(letterTimingOf('custom', 0, 0)).toEqual({ staggerMs: 60, durationMs: 450 });
    expect(letterTimingOf('decode', 0, 0)).toEqual({ staggerMs: 60, durationMs: 400 });
    expect(letterTimingOf(null, 0, 700)).toEqual({ staggerMs: 60, durationMs: 0 });
  });

  it('numbers the letters in the order they are read, across lines, keeping emoji whole', () => {
    expect(lettersOf('あ👍\nい').map((line) => line.map((letter) => [letter.text, letter.rank]))).toEqual([
      [
        ['あ', 0],
        ['👍', 1],
      ],
      [['い', 2]],
    ]);
  });

  it('keeps a skin-toned emoji, one joined from several and a kana with its mark joined on as one letter each', () => {
    expect(
      lettersOf('👍🏽👨‍👩‍👧が')
        .flat()
        .map((letter) => letter.text)
    ).toEqual(['👍🏽', '👨‍👩‍👧', 'が']);
  });

  it('types each letter down at its turn, and fades each in over its while', () => {
    const typed = runOf({ motion: 'type', stagger: 100 });
    expect(letterPoseAt(typed, 2, 199).opacity).toBe(0);
    expect(letterPoseAt(typed, 2, 200).opacity).toBe(1);

    const faded = runOf({ motion: 'fade', stagger: 100, duration: 400 });
    expect(letterPoseAt(faded, 1, 300).opacity).toBeCloseTo(0.5);
  });

  it('settles every letter at rest once it has come on', () => {
    for (const motion of ['type', 'fade', 'pop', 'slide', 'custom', 'decode']) {
      expect(letterPoseAt(runOf({ motion }), 3, 2000), motion).toEqual(LETTER_AT_REST);
    }
  });

  it('keeps waving and shaking letters within a small reach, the same on every screen', () => {
    const wave = runOf({ motion: 'wave' }, { sizePx: 40 });
    for (let at = 0; at < 2000; at += 37) expect(Math.abs(letterPoseAt(wave, 2, at).dy)).toBeLessThan(5);

    const shake = runOf({ motion: 'shake' }, { sizePx: 40 });
    expect(letterPoseAt(shake, 1, 123)).toEqual(letterPoseAt(shake, 1, 123));
    expect(Math.abs(letterPoseAt(shake, 1, 123).dx)).toBeLessThan(2.5);
  });

  describe('the order they come on in', () => {
    it('comes on from the last letter, a stagger apart', () => {
      const run = runOf({ motion: 'type', stagger: 100, detail: { order: 'reverse' } });

      expect(onAt(run, 0)).toEqual([4]);
      expect(onAt(run, 100)).toEqual([3, 4]);
      expect(onAt(run, 400)).toEqual([0, 1, 2, 3, 4]);
    });

    it('comes on from the middle outwards, the right first on an odd count and the left first on an even one', () => {
      const turns = (count: number) =>
        Array.from({ length: count }, (_, index) => index).sort(
          (a, b) => letterTurnOf(a, count, 'center') - letterTurnOf(b, count, 'center')
        );

      expect(turns(5).map((index) => 'ABCDE'[index])).toEqual(['C', 'D', 'B', 'E', 'A']);
      expect(turns(4).map((index) => 'ABCD'[index])).toEqual(['B', 'C', 'A', 'D']);
    });

    it('counts on across a line break, which is no letter', () => {
      const run = runOf({ motion: 'type', stagger: 100 }, { count: 3 });
      const ranks = lettersOf('AB\nC').flat();

      expect(ranks.map((letter) => letter.rank)).toEqual([0, 1, 2]);
      expect(letterPoseAt(run, 2, 199).opacity).toBe(0);
      expect(letterPoseAt(run, 2, 200).opacity).toBe(1);
    });

    it('sends the wave the other way when the letters come on from the last', () => {
      const forward = runOf({ motion: 'wave' });
      const reverse = runOf({ motion: 'wave', detail: { order: 'reverse' } });

      expect(letterPoseAt(reverse, 4, 300).dy).toBeCloseTo(letterPoseAt(forward, 0, 300).dy);
      expect(letterPoseAt(reverse, 0, 300).dy).toBeCloseTo(letterPoseAt(forward, 4, 300).dy);
    });
  });

  describe('which way and how far they travel', () => {
    it('pops in from three hundred percent of its size to the right, travelling left, overshooting as it lands', () => {
      const run = runOf({ motion: 'pop', duration: 300, detail: { dir: 'left', dist: 300 } });

      expect(letterPoseAt(run, 0, 0)).toMatchObject({ dx: 300, dy: 0 });
      expect(letterPoseAt(run, 0, 150).dx).toBeCloseTo(150);
      expect(Math.max(...[150, 200, 250].map((at) => letterPoseAt(run, 0, at).scale))).toBeGreaterThan(1);
      expect(letterPoseAt(run, 0, 300)).toEqual(LETTER_AT_REST);
    });

    it('slides up from half its size below where nothing is set, as before', () => {
      const run = runOf({ motion: 'slide' });

      expect(letterPoseAt(run, 0, 0)).toMatchObject({ dx: 0, dy: 50, opacity: 0 });
    });

    it('travels down, right and up on the screen as it is told', () => {
      const from = (dir: 'up' | 'down' | 'right') =>
        letterPoseAt(runOf({ motion: 'slide', detail: { dir, dist: 100 } }), 0, 0);

      expect(from('up')).toMatchObject({ dx: 0, dy: 100 });
      expect(from('down')).toMatchObject({ dx: 0, dy: -100 });
      expect(from('right')).toMatchObject({ dx: -100, dy: 0 });
    });
  });

  describe('leaning', () => {
    it('leans the letters each the other way from the one before, and keeps them leaning once on', () => {
      const run = runOf({ motion: 'fade', detail: { tilt: 20 } });

      expect(letterPoseAt(run, 0, 5000).rotateDeg).toBe(-20);
      expect(letterPoseAt(run, 1, 5000).rotateDeg).toBe(20);
      expect(letterAtRest(run.spec, 2).rotateDeg).toBe(-20);
    });

    it('leans every letter the same way when told to', () => {
      const run = runOf({ motion: 'fade', detail: { tilt: 20, tiltMode: 'uniform' } });

      expect([0, 1, 2].map((index) => letterPoseAt(run, index, 5000).rotateDeg)).toEqual([20, 20, 20]);
    });
  });

  describe('going off', () => {
    it('fades each letter out in its turn, the last gone as its layer goes', () => {
      const run = runOf({ motion: 'type', stagger: 60, detail: { exit: 'fade', exitMs: 300 } });

      expect(letterPoseAt(run, 0, 2460).opacity).toBe(1);
      expect(letterPoseAt(run, 0, 2610).opacity).toBeCloseTo(0.5);
      expect(letterPoseAt(run, 0, 2760).opacity).toBe(0);
      expect(letterPoseAt(run, 4, 2700).opacity).toBe(1);
      expect(letterPoseAt(run, 4, 3000).opacity).toBe(0);
    });

    it('closes up the stagger of going off, never of coming on, where they cannot all go a stagger apart', () => {
      const run = runOf({ motion: 'type', stagger: 60, detail: { exit: 'fade' } }, { count: 100, onScreenMs: 2000 });

      const apart = (2000 - 300) / 99;

      expect(Array.from({ length: 100 }, (_, index) => letterPoseAt(run, index, 2000).opacity)).toEqual(
        Array(100).fill(0)
      );
      expect(letterPoseAt(run, 0, 150).opacity).toBeCloseTo(0.5);
      expect(letterPoseAt(run, 1, apart + 150).opacity).toBeCloseTo(0.5);
      expect(letterPoseAt(run, 1, 59).opacity).toBe(0);
      expect(letterPoseAt(run, 1, 60).opacity).toBeCloseTo(1 - (60 - apart) / 300);
    });

    it('shrinks a letter away, and lifts one half its size as it fades', () => {
      const shrink = runOf({ motion: 'fade', detail: { exit: 'shrink' } }, { count: 1 });
      const rise = runOf({ motion: 'fade', detail: { exit: 'rise' } }, { count: 1 });

      expect(letterPoseAt(shrink, 0, 2850).scale).toBeCloseTo(0.5);
      expect(letterPoseAt(shrink, 0, 3000)).toMatchObject({ scale: 0, opacity: 0 });
      expect(letterPoseAt(rise, 0, 3000)).toMatchObject({ dy: -50, opacity: 0 });
    });

    it('goes back the way it came: a popped letter back three hundred percent to the right, shrinking', () => {
      const run = runOf({ motion: 'pop', detail: { dir: 'left', dist: 300, exit: 'back' } }, { count: 1 });

      expect(letterPoseAt(run, 0, 2700)).toEqual(LETTER_AT_REST);
      expect(letterPoseAt(run, 0, 2850).dx).toBeGreaterThan(100);
      expect(letterPoseAt(run, 0, 3000)).toMatchObject({ dx: 300, opacity: 0 });
      expect(letterPoseAt(run, 0, 3000).scale).toBeCloseTo(0);
    });

    it('goes back by disappearing in its turn when typed, and by fading when nothing brought it in', () => {
      const typed = runOf({ motion: 'type', detail: { exit: 'back' } }, { count: 1 });
      const still = runOf({ detail: { exit: 'back' } }, { count: 1 });

      expect(letterPoseAt(typed, 0, 2999).opacity).toBe(1);
      expect(letterPoseAt(typed, 0, 3000).opacity).toBe(0);
      expect(letterPoseAt(still, 0, 2850).opacity).toBeCloseTo(0.5);
    });
  });

  describe('coming on freely', () => {
    it('starts bold where nothing is set: three letters up, three times its size, a quarter turn back, unseen and soft', () => {
      const run = runOf({ motion: 'custom' });

      expect(letterPoseAt(run, 0, 0)).toEqual({ dx: 0, dy: -300, rotateDeg: -90, scale: 3, opacity: 0, blurPx: 6 });
    });

    it('comes from where it is told, along the curve it is told, the same curve a keyframe eases along', () => {
      const run = runOf({
        motion: 'custom',
        duration: 400,
        detail: {
          fromX: 4,
          fromY: 0,
          fromScale: 3,
          fromRotate: 180,
          fromOpacity: 0,
          fromBlur: 8,
          curve: 'outBack',
        },
      });
      const left = 1 - easingAt('outBack', 0.5);

      expect(letterPoseAt(run, 0, 0)).toMatchObject({
        dx: 400,
        dy: 0,
        rotateDeg: 180,
        scale: 3,
        opacity: 0,
        blurPx: 8,
      });
      expect(letterPoseAt(run, 0, 200).dx).toBeCloseTo(400 * left);
      expect(letterPoseAt(run, 0, 200).rotateDeg).toBeCloseTo(180 * left);
      expect(letterPoseAt(run, 0, 400)).toEqual(LETTER_AT_REST);
    });

    it('never shows a letter more than whole nor softens it below sharp as its curve overshoots', () => {
      for (const curve of CUT_IN_EASING_NAMES) {
        const run = runOf({ motion: 'custom', detail: { curve } });
        for (let at = 0; at <= 500; at += 10) {
          const pose = letterPoseAt(run, 0, at);
          expect(pose.opacity, curve).toBeLessThanOrEqual(1);
          expect(pose.blurPx, curve).toBeGreaterThanOrEqual(0);
        }
      }
    });

    it('goes back to where it started when it goes back the way it came', () => {
      const run = runOf({ motion: 'custom', detail: { exit: 'back' } }, { count: 1 });

      expect(letterPoseAt(run, 0, 3000)).toEqual(letterPoseAt(run, 0, 0));
    });
  });

  describe('decoding', () => {
    it('stands every letter whole and still from the first, scrambled until it settles in its turn', () => {
      const run = runOf({ motion: 'decode', stagger: 80, duration: 400 }, { count: 9 });

      expect(letterPoseAt(run, 8, 0)).toEqual(LETTER_AT_REST);
      expect([0, 5, 7, 8].map((index) => letterScrambledAt(run, index, 399 + index * 80))).toEqual(Array(4).fill(true));
      expect([0, 5, 7, 8].map((index) => letterScrambledAt(run, index, 400 + index * 80))).toEqual(
        Array(4).fill(false)
      );
    });

    it('settles from the middle outwards when told to', () => {
      const run = runOf({ motion: 'decode', stagger: 100, duration: 0, detail: { order: 'center' } });

      expect([0, 1, 2, 3, 4].filter((index) => !letterScrambledAt(run, index, 450))).toEqual([2]);
      expect([0, 1, 2, 3, 4].filter((index) => !letterScrambledAt(run, index, 550))).toEqual([2, 3]);
    });

    it('turns a letter going back the way it came to scrambled glyphs, and takes it away at the end of its going off', () => {
      const run = runOf({ motion: 'decode', detail: { exit: 'back', exitMs: 300 } }, { count: 1 });

      expect(letterScrambledAt(run, 0, 2699)).toBe(false);
      expect(letterScrambledAt(run, 0, 2700)).toBe(true);
      expect(letterPoseAt(run, 0, 2999).opacity).toBe(1);
      expect(letterPoseAt(run, 0, 3000).opacity).toBe(0);
    });

    it('scrambles no letter of any other motion', () => {
      for (const motion of ['', 'type', 'fade', 'pop', 'slide', 'wave', 'shake', 'custom']) {
        const run = runOf({ motion, detail: { exit: 'back' } });
        expect(letterScrambledAt(run, 0, 0), motion).toBe(false);
        expect(letterScramblingEndsMs(run), motion).toBe(0);
      }
    });

    it('scrambles no letter past the last settling, or past the layer’s end where they go back', () => {
      const settling = runOf({ motion: 'decode', stagger: 80, duration: 400 }, { count: 9 });
      const goingBack = runOf({ motion: 'decode', detail: { exit: 'back' } }, { count: 9, onScreenMs: 2500 });

      expect(letterScramblingEndsMs(settling)).toBe(8 * 80 + 400);
      expect(letterScramblingEndsMs(goingBack)).toBe(2500);
      for (let index = 0; index < 9; index++) {
        expect(letterScrambledAt(settling, index, 1040)).toBe(false);
        expect(letterScrambledAt(goingBack, index, 2500)).toBe(true);
      }
    });

    it('gives a decoding letter only the frames its going off needs, going all at once when it goes back', () => {
      const window = { startMs: 0, endMs: 3000 };

      expect(letterFrames(runOf({ motion: 'decode' }), 2, window, 3000)).toHaveLength(2);
      const back = letterFrames(runOf({ motion: 'decode', detail: { exit: 'back' } }), 2, window, 3000);
      expect(back.map((frame) => frame.opacity)).toEqual([1, 1, 0, 0]);
    });
  });

  describe('the settings asked for', () => {
    const takes = (fields: Parameters<typeof runOf>[0]) => {
      const { spec } = runOf(fields);
      return (setting: LetterSetting) => letterSettingTakes(spec, setting);
    };

    it('asks for a stagger and an order where the letters come on or go off in turn', () => {
      expect(takes({ motion: 'fade' })('stagger')).toBe(true);
      expect(takes({ motion: 'shake' })('stagger')).toBe(false);
      expect(takes({ motion: 'shake', detail: { exit: 'fade' } })('order')).toBe(true);
      expect(takes({})('stagger')).toBe(false);
      expect(takes({ detail: { exit: 'rise' } })('stagger')).toBe(true);
      expect(takes({ motion: 'wave' })('order')).toBe(true);
    });

    it('asks for a duration where each letter takes a while', () => {
      expect(['type', 'shake', ''].map((motion) => takes({ motion })('duration'))).toEqual([false, false, false]);
      expect(
        ['fade', 'pop', 'slide', 'wave', 'custom', 'decode'].every((motion) => takes({ motion })('duration'))
      ).toBe(true);
    });

    it('asks which way and how far only of popping and sliding letters, and how far of rising ones', () => {
      expect(['pop', 'slide'].every((motion) => takes({ motion })('dir'))).toBe(true);
      expect(['fade', 'custom', 'decode', ''].some((motion) => takes({ motion })('dir'))).toBe(false);
      expect(takes({ motion: 'fade' })('dist')).toBe(false);
      expect(takes({ motion: 'fade', detail: { exit: 'rise' } })('dist')).toBe(true);
    });

    it('asks for a lean and a going off always, how to lean only for a lean, and how long to go off only for a going off', () => {
      expect(takes({})('tilt')).toBe(true);
      expect(takes({})('exit')).toBe(true);
      expect(takes({})('tiltMode')).toBe(false);
      expect(takes({ detail: { tilt: 5 } })('tiltMode')).toBe(true);
      expect(takes({})('exitMs')).toBe(false);
      expect(takes({ detail: { exit: 'shrink' } })('exitMs')).toBe(true);
    });

    it('asks where a letter starts and along what curve only of letters coming on freely', () => {
      const free = ['fromX', 'fromY', 'fromScale', 'fromRotate', 'fromOpacity', 'fromBlur', 'curve'] as const;

      expect(free.every((setting) => takes({ motion: 'custom' })(setting))).toBe(true);
      expect(free.some((setting) => takes({ motion: 'pop' })(setting))).toBe(false);
    });
  });

  describe('letters coming on too late', () => {
    it('says when the last letter has come on, and nothing for letters that do not come on in turn', () => {
      expect(lettersOnByMs(runOf({ motion: 'fade', stagger: 100, duration: 400 }).spec, 5)).toBe(800);
      expect(lettersOnByMs(runOf({ motion: 'type', stagger: 100 }).spec, 5)).toBe(400);
      expect(lettersOnByMs(runOf({ motion: 'wave' }).spec, 5)).toBe(0);
      expect(lettersOnByMs(runOf({}).spec, 5)).toBe(0);
    });

    it('tells a layer that goes before its last letter has come on', () => {
      const run = runOf({ motion: 'fade', stagger: 100, duration: 400 });

      expect(lettersOutrunLayer({ ...run, onScreenMs: 800 })).toBe(false);
      expect(lettersOutrunLayer({ ...run, onScreenMs: 799 })).toBe(true);
    });
  });

  describe('drawsByLetter()', () => {
    const still = letterSpecOf({ letterMotion: '', letterStaggerMs: 0, letterDurationMs: 0, letterDetail: '' });

    it('draws words a letter at a time where the letters move, lean or go off on their own, and whole otherwise', () => {
      const lean = { ...still, detail: { ...LETTER_DETAIL_DEFAULTS, tilt: 10 } };
      const leave = { ...still, detail: { ...LETTER_DETAIL_DEFAULTS, exit: 'fade' as const } };

      expect(drawsByLetter(still, 'ドン')).toBe(false);
      expect(drawsByLetter({ ...still, motion: 'fade' }, 'ドン')).toBe(true);
      expect(drawsByLetter(lean, 'ドン')).toBe(true);
      expect(drawsByLetter(leave, 'ドン')).toBe(true);
    });

    it('draws words holding letters written right to left whole', () => {
      const moving = { ...still, motion: 'pop' as const };

      expect(drawsByLetter(moving, 'שלום')).toBe(false);
      expect(drawsByLetter(moving, 'مرحبا')).toBe(false);
      expect(drawsByLetter(moving, 'A\u200FB')).toBe(false);
      expect(drawsByLetter(moving, 'ACCESS 許可 접근')).toBe(true);
    });

    it('draws words of more letters than it may move whole, counting a line break as none', () => {
      const moving = { ...still, motion: 'pop' as const };

      expect(drawsByLetter(moving, 'あ'.repeat(LETTER_COUNT_MAX))).toBe(true);
      expect(drawsByLetter(moving, 'あ'.repeat(LETTER_COUNT_MAX) + '\n')).toBe(true);
      expect(drawsByLetter(moving, '👍🏽'.repeat(LETTER_COUNT_MAX))).toBe(true);
      expect(drawsByLetter(moving, 'あ'.repeat(LETTER_COUNT_MAX + 1))).toBe(false);
    });
  });

  describe('letterFrames()', () => {
    it('spans the whole scene in its keyframes, with a letter’s first and last moments among them', () => {
      const run = runOf({ motion: 'fade', stagger: 100, duration: 400 }, { sizePx: 40, onScreenMs: 2000 });
      const frames = letterFrames(run, 1, { startMs: 1000, endMs: 3000 }, 4000);

      expect(frames[0].offset).toBe(0);
      expect(frames.at(-1)!.offset).toBe(1);
      expect(frames.map((frame) => frame.offset)).toEqual(expect.arrayContaining([1100 / 4000, 1500 / 4000]));
      expect(frames.find((frame) => frame.offset === 1100 / 4000)!.opacity).toBe(0);
      expect(frames.find((frame) => frame.offset === 1500 / 4000)!.opacity).toBe(1);
    });

    it('samples a letter that keeps moving no more than it is allowed, going off or not', () => {
      const window = { startMs: 0, endMs: 60_000 };
      const run = runOf({ motion: 'wave' }, { onScreenMs: 60_000 });
      const leaving = runOf({ motion: 'wave', detail: { exit: 'fade' } }, { onScreenMs: 60_000 });

      expect(letterFrames(run, 0, window, 60_000, 100).length).toBeLessThanOrEqual(104);
      expect(letterFrames(leaving, 0, window, 60_000, 100).length).toBeLessThanOrEqual(104);
    });

    it('puts a letter’s going off among its frames, the last frame of the last letter gone', () => {
      const run = runOf({ motion: 'fade', detail: { exit: 'fade' } });
      const frames = letterFrames(run, 4, { startMs: 0, endMs: 3000 }, 3000);

      expect(frames.find((frame) => frame.offset === 2700 / 3000)!.opacity).toBe(1);
      expect(frames.at(-1)!.opacity).toBe(0);
    });

    it('gives a filter only to a letter that is soft at some moment, and then in every frame', () => {
      const sharp = letterFrames(runOf({ motion: 'pop' }), 0, { startMs: 0, endMs: 3000 }, 3000);
      const soft = letterFrames(runOf({ motion: 'custom' }), 0, { startMs: 0, endMs: 3000 }, 3000);

      expect(sharp.every((frame) => frame.filter === undefined)).toBe(true);
      expect(soft[0].filter).toBe('blur(6px)');
      expect(soft.at(-1)!.filter).toBe('blur(0px)');
    });

    it('cuts a letter coming on freely finer than one popping in, and no finer than its budget allows', () => {
      const between = (frames: { offset: number }[]) =>
        frames.filter((frame) => frame.offset > 0 && frame.offset < 450 / 3000).length;
      const window = { startMs: 0, endMs: 3000 };

      expect(between(letterFrames(runOf({ motion: 'custom' }), 0, window, 3000))).toBeGreaterThan(
        between(letterFrames(runOf({ motion: 'pop', duration: 450 }), 0, window, 3000))
      );
      expect(
        letterFrames(runOf({ motion: 'custom', detail: { exit: 'back' } }), 0, window, 3000, 30).length
      ).toBeLessThanOrEqual(30);
    });

    it('turns to nothing random, so every screen and every video shows the same', () => {
      const random = vi.spyOn(Math, 'random');
      for (const motion of ['type', 'fade', 'pop', 'slide', 'wave', 'shake', 'custom', '']) {
        const run = runOf({ motion, detail: { order: 'center', tilt: 12, exit: 'back' } });
        for (let index = 0; index < run.count; index++) letterFrames(run, index, { startMs: 0, endMs: 3000 }, 3000);
      }

      expect(random).not.toHaveBeenCalled();
      random.mockRestore();
    });
  });
});
