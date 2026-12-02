import {
  letterFrames,
  type LetterMotion,
  letterPoseAt,
  type LetterRun,
  letterSpecOf,
} from '@axe/domain/media/cut-in-letter-motion';
import { fingerprint } from '@axe/testing/fingerprint';

const MOTIONS: readonly LetterMotion[] = ['type', 'fade', 'pop', 'slide', 'wave', 'shake'];
const TIMINGS: readonly [number, number][] = [
  [0, 0],
  [130, 700],
  [25, 60],
];
const RANKS = [0, 1, 7];
const WINDOWS = [
  { window: { startMs: 0, endMs: 1000 }, sceneMs: 1000 },
  { window: { startMs: 250, endMs: 1800 }, sceneMs: 2400 },
];
const SIZES = [40, 100];
const BUDGETS = [240, 30];

/** A layer's letters with nothing set but the motion and its timing, as every layer had before. */
function runOf(motion: LetterMotion, stagger: number, duration: number, sizePx: number): LetterRun {
  const spec = letterSpecOf({
    letterMotion: motion,
    letterStaggerMs: stagger,
    letterDurationMs: duration,
    letterDetail: undefined,
  });
  return { spec, count: 8, sizePx, onScreenMs: 1000 };
}

describe('the six letter motions as they stood before the letters had detail of their own', () => {
  it('hands the browser the same keyframes for every letter', () => {
    const found: Record<string, string> = {};
    for (const motion of MOTIONS) {
      for (const [stagger, duration] of TIMINGS) {
        const frames = [];
        for (const rank of RANKS)
          for (const { window, sceneMs } of WINDOWS)
            for (const size of SIZES)
              for (const budget of BUDGETS)
                frames.push(letterFrames(runOf(motion, stagger, duration, size), rank, window, sceneMs, budget));
        found[`${motion} ${stagger}/${duration}`] = fingerprint(JSON.stringify(frames));
      }
    }
    expect(found).toMatchInlineSnapshot(`
      {
        "fade 0/0": "25201:e6c9773d",
        "fade 130/700": "23045:ed3e60a9",
        "fade 25/60": "25869:0c9f9319",
        "pop 0/0": "26425:63adb941",
        "pop 130/700": "23557:e24e6e05",
        "pop 25/60": "26473:092e7205",
        "shake 0/0": "76612:f86a9134",
        "shake 130/700": "76612:f86a9134",
        "shake 25/60": "76612:f86a9134",
        "slide 0/0": "26065:3d4b0c7f",
        "slide 130/700": "23557:f6ad473b",
        "slide 25/60": "26425:dd88e3cf",
        "type 0/0": "9385:2a75fe6d",
        "type 130/700": "9385:2de24675",
        "type 25/60": "9393:613d9d25",
        "wave 0/0": "71396:ecdfd92f",
        "wave 130/700": "71427:327eaa70",
        "wave 25/60": "70495:561548bf",
      }
    `);
  });

  it('stands every letter in the same place at every moment', () => {
    const found: Record<string, string> = {};
    for (const motion of MOTIONS) {
      for (const [stagger, duration] of TIMINGS) {
        const poses = [];
        for (const rank of RANKS)
          for (const size of SIZES)
            for (let at = -50; at < 2500; at += 23) {
              const { dx, dy, rotateDeg, scale, opacity } = letterPoseAt(
                runOf(motion, stagger, duration, size),
                rank,
                at
              );
              poses.push([dx, dy, rotateDeg, scale, opacity]);
            }
        found[`${motion} ${stagger}/${duration}`] = fingerprint(JSON.stringify(poses));
      }
    }
    expect(found).toMatchInlineSnapshot(`
      {
        "fade 0/0": "8435:759fa6f7",
        "fade 130/700": "10819:0038d471",
        "fade 25/60": "8177:a7930f8d",
        "pop 0/0": "11617:185d03ef",
        "pop 130/700": "17011:9d535524",
        "pop 25/60": "9164:2b1b61c9",
        "shake 0/0": "42250:7163b9ec",
        "shake 130/700": "42250:7163b9ec",
        "shake 25/60": "42250:7163b9ec",
        "slide 0/0": "10946:09f80d05",
        "slide 130/700": "14008:2a4e0cda",
        "slide 25/60": "8446:19a73176",
        "type 0/0": "7993:45656945",
        "type 130/700": "7993:9bf2cd15",
        "type 25/60": "7993:4bedb765",
        "wave 0/0": "19170:06a6f06d",
        "wave 130/700": "19116:a65ec273",
        "wave 25/60": "18965:428b4829",
      }
    `);
  });
});
