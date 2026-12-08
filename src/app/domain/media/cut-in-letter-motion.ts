/**
 * The ways a text layer's letters can come on one at a time, and where each letter stands at a
 * moment.
 *
 * Like the running touches in `cut-in-effect.ts`, a letter's pose is a function of the clock and
 * nothing else, so the keyframes handed to the browser and the frames of a replay video come out
 * the same. Both read a layer through `letterSpecOf`, decide through `drawsByLetter` whether its
 * letters are drawn one at a time, and pose each through `letterPoseAt`.
 */
import { clamp, clamp01 } from '@axe/core/util/clamp';
import { toGraphemes } from '@axe/core/util/graphemes';
import { easingAt } from '@axe/domain/media/cubic-bezier';
import {
  type LetterDetail,
  type LetterDirection,
  type LetterOrder,
  readLetterDetail,
} from '@axe/domain/media/cut-in-letter-detail';

/**
 * `type` puts each letter down at once, as a typewriter does; `fade`, `pop` and `slide` bring each
 * in over a short while; `wave` and `shake` keep the letters moving once they are on; `custom`
 * brings each in from where the layer's finer settings say it starts; `decode` shows every letter
 * from the first as a glyph that keeps turning to another, each settling on its own letter in turn.
 */
export const LETTER_MOTIONS = ['type', 'fade', 'pop', 'slide', 'wave', 'shake', 'custom', 'decode'] as const;
export type LetterMotion = (typeof LETTER_MOTIONS)[number];

/** The motion a stored value names, or null for none, which is how empty and unknown values read. */
export function letterMotionOf(value: unknown): LetterMotion | null {
  return typeof value === 'string' && (LETTER_MOTIONS as readonly string[]).includes(value)
    ? (value as LetterMotion)
    : null;
}

/** Where a letter stands, in the layer's own pixels, and how much of it shows. */
export interface LetterPose {
  readonly dx: number;
  readonly dy: number;
  readonly rotateDeg: number;
  readonly scale: number;
  readonly opacity: number;
  /** How soft the letter is drawn, in the layer's own pixels; 0 for sharp. */
  readonly blurPx: number;
}

/** A letter at rest: where the words put it, wholly shown. */
export const LETTER_AT_REST: LetterPose = { dx: 0, dy: 0, rotateDeg: 0, scale: 1, opacity: 1, blurPx: 0 };

/**
 * How far apart the letters start, and how long one takes. For `wave` they are how far behind the
 * one before each letter rises and how long a rise and fall takes; `shake` uses neither.
 */
export interface LetterTiming {
  readonly staggerMs: number;
  readonly durationMs: number;
}

const DEFAULT_TIMING: Readonly<Record<LetterMotion, LetterTiming>> = {
  type: { staggerMs: 70, durationMs: 0 },
  fade: { staggerMs: 60, durationMs: 400 },
  pop: { staggerMs: 60, durationMs: 300 },
  slide: { staggerMs: 60, durationMs: 350 },
  wave: { staggerMs: 90, durationMs: 1000 },
  shake: { staggerMs: 0, durationMs: 0 },
  custom: { staggerMs: 60, durationMs: 450 },
  decode: { staggerMs: 60, durationMs: 400 },
};

/** The timing of letters that do not come on one at a time, whose stagger only spaces out their going off. */
const STILL_TIMING: LetterTiming = { staggerMs: 60, durationMs: 0 };

/** The bounds a stagger and a duration set by hand are held to. */
export const LETTER_STAGGER_MAX_MS = 1000;
export const LETTER_DURATION_MIN_MS = 50;
export const LETTER_DURATION_MAX_MS = 3000;

/**
 * The timing a motion runs at: what was set for the layer, held to its bounds, or the motion's own
 * where 0 or nothing usable was set.
 */
export function letterTimingOf(motion: LetterMotion | null, staggerMs: unknown, durationMs: unknown): LetterTiming {
  const base = motion ? DEFAULT_TIMING[motion] : STILL_TIMING;
  const stagger = Number(staggerMs);
  const duration = Number(durationMs);
  return {
    staggerMs: Number.isFinite(stagger) && stagger > 0 ? Math.min(LETTER_STAGGER_MAX_MS, stagger) : base.staggerMs,
    durationMs:
      Number.isFinite(duration) && duration > 0 && base.durationMs > 0
        ? clamp(duration, LETTER_DURATION_MIN_MS, LETTER_DURATION_MAX_MS)
        : base.durationMs,
  };
}

/** The fields a layer keeps its letters' motion in, which a synced layer and a recorded one both have. */
export const LETTER_FIELD_NAMES = ['letterMotion', 'letterStaggerMs', 'letterDurationMs', 'letterDetail'] as const;
export type LetterFields = { readonly [K in (typeof LETTER_FIELD_NAMES)[number]]: unknown };

/** Everything a layer says about its letters, read once. */
export interface LetterSpec {
  /** Null for none: the letters stand still, unless they lean or go off. */
  readonly motion: LetterMotion | null;
  readonly timing: LetterTiming;
  readonly detail: LetterDetail;
}

/** What a layer says about its letters, read from its fields with anything unusable read as the default. */
export function letterSpecOf(fields: LetterFields): LetterSpec {
  const motion = letterMotionOf(fields.letterMotion);
  return {
    motion,
    timing: letterTimingOf(motion, fields.letterStaggerMs, fields.letterDurationMs),
    detail: readLetterDetail(fields.letterDetail),
  };
}

/** One letter of a text, with its place among the letters as they are read. */
export interface PlacedLetter {
  readonly text: string;
  readonly rank: number;
}

/**
 * The letters of a text, a line to a list, each with its place among the letters as they are read.
 * Line breaks are not letters; spaces are, so the gap they leave comes on in its turn.
 */
export function lettersOf(text: string): PlacedLetter[][] {
  let rank = 0;
  return text.split('\n').map((line) => toGraphemes(line).map((letter) => ({ text: letter, rank: rank++ })));
}

/** The most letters a layer has drawn one at a time; past it the words are drawn all at once. */
export const LETTER_COUNT_MAX = 1000;

/**
 * Letters of scripts written right to left, and the marks that turn writing that way. Set one at a
 * time they would stand in the wrong order and lose their joins, so words holding any are drawn whole.
 */
const RIGHT_TO_LEFT =
  /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Samaritan}\p{Script=Mandaic}\p{Script=Adlam}\u200F\u202B\u202E\u2067]/u;

/**
 * Whether a layer's words are drawn a letter at a time: where its letters move, lean or go off on
 * their own, unless the words hold letters written right to left or more letters than
 * `LETTER_COUNT_MAX`. The stage and the replay video both decide here.
 */
export function drawsByLetter(spec: LetterSpec, words: string): boolean {
  if (!spec.motion && spec.detail.tilt === 0 && spec.detail.exit === 'none') return false;
  if (RIGHT_TO_LEFT.test(words)) return false;
  return words.length <= LETTER_COUNT_MAX || letterCountOf(words) <= LETTER_COUNT_MAX;
}

/** How many letters a text has, line breaks left out, as `lettersOf` numbers them. */
function letterCountOf(text: string): number {
  return text.split('\n').reduce((count, line) => count + toGraphemes(line).length, 0);
}

/**
 * Which turn the letter at `index` of `count`, in reading order, takes in coming on and going off.
 * From the middle, the middle letter goes first and the rest follow outwards, the right before the
 * left on an odd count and the left before the right on an even one.
 */
export function letterTurnOf(index: number, count: number, order: LetterOrder): number {
  if (order === 'reverse') return Math.max(0, count - 1 - index);
  if (order === 'center') {
    const away = index - Math.floor((count - 1) / 2);
    return away > 0 ? away * 2 - 1 : -away * 2;
  }
  return index;
}

/** Whether a motion keeps the letters moving once they are on, rather than settling. */
export function letterMotionKeepsMoving(motion: LetterMotion): boolean {
  return motion === 'wave' || motion === 'shake';
}

/** A setting of a layer's letters: one of its two timings, or one of its finer settings. */
export type LetterSetting = 'stagger' | 'duration' | keyof LetterDetail;

/**
 * Whether a setting changes how a layer's letters show, given the rest of what the layer says. One
 * that does not is not asked for, though what it holds is kept and works again once it does.
 */
export function letterSettingTakes(spec: LetterSpec, setting: LetterSetting): boolean {
  const { motion, detail } = spec;
  const leaves = detail.exit !== 'none';
  switch (setting) {
    case 'stagger':
    case 'order':
      return (motion !== null && motion !== 'shake') || leaves;
    case 'duration':
      return motion !== null && motion !== 'type' && motion !== 'shake';
    case 'dir':
      return motion === 'pop' || motion === 'slide';
    case 'dist':
      return motion === 'pop' || motion === 'slide' || detail.exit === 'rise';
    case 'tilt':
    case 'exit':
      return true;
    case 'tiltMode':
      return detail.tilt !== 0;
    case 'exitMs':
      return leaves;
    case 'fromX':
    case 'fromY':
    case 'fromScale':
    case 'fromRotate':
    case 'fromOpacity':
    case 'fromBlur':
    case 'curve':
      return motion === 'custom';
  }
}

/**
 * When the last of `count` letters has come on, in ms after their layer came on; 0 where the letters
 * do not come on one at a time.
 */
export function lettersOnByMs(spec: LetterSpec, count: number): number {
  if (!spec.motion || letterMotionKeepsMoving(spec.motion)) return 0;
  return Math.max(0, count - 1) * spec.timing.staggerMs + spec.timing.durationMs;
}

/** Whether the layer goes before its last letter has come on, which coming on never closes up for. */
export function lettersOutrunLayer(run: LetterRun): boolean {
  return lettersOnByMs(run.spec, run.count) > Math.max(0, run.onScreenMs);
}

/**
 * Whether the letter at `index`, in reading order, shows a scrambled glyph `sinceMs` after its layer
 * came on: a decoding letter until it has settled in its turn, and again once it starts going back
 * the way it came.
 */
export function letterScrambledAt(run: LetterRun, index: number, sinceMs: number): boolean {
  if (run.spec.motion !== 'decode') return false;
  const since = Math.max(0, sinceMs);
  const turn = letterTurnOf(index, run.count, run.spec.detail.order);
  if (progress(turn, since, run.spec.timing) < 1) return true;
  return run.spec.detail.exit === 'back' && since >= goingOffSpan(run, turn).fromMs;
}

/** How long after its layer came on any of its letters may show a scrambled glyph; 0 where none ever does. */
export function letterScramblingEndsMs(run: LetterRun): number {
  if (run.spec.motion !== 'decode') return 0;
  return run.spec.detail.exit === 'back' ? Math.max(0, run.onScreenMs) : lettersOnByMs(run.spec, run.count);
}

/** What a layer's letters are posed by in one showing of it. */
export interface LetterRun {
  readonly spec: LetterSpec;
  /** How many letters the layer shows, which the order from the middle and the going off count. */
  readonly count: number;
  /** How big the letters are, in the layer's own pixels. */
  readonly sizePx: number;
  /** How long the layer is on screen, which the last letter has gone off by. */
  readonly onScreenMs: number;
}

/** How far a popping letter, a sliding one and a rising one travel, as a share of the letter size. */
const POP_REACH = 0.25;
const SLIDE_REACH = 0.5;
const RISE_REACH = 0.5;
/** How long a letter takes to go off where nothing is set, and how far apart they go where nothing spaces them. */
const EXIT_MS = 300;
const EXIT_STAGGER_MS = 60;

/**
 * Where the letter at `index`, in reading order, stands `sinceMs` after its layer came on. Before
 * the layer comes on the letters stand as they do at its first moment.
 */
export function letterPoseAt(run: LetterRun, index: number, sinceMs: number): LetterPose {
  const since = Math.max(0, sinceMs);
  const { spec } = run;
  const turn = letterTurnOf(index, run.count, spec.detail.order);
  const comingOn = progress(turn, since, spec.timing);
  const on = poseComingOn(spec, index, turn, since, comingOn, run.sizePx);
  return leaning(goingOff(on, run, turn, since, comingOn), spec.detail, index);
}

/** Where a letter stands with nothing moving it: at rest, leaning as the layer says. */
export function letterAtRest(spec: LetterSpec, index: number): LetterPose {
  return leaning(LETTER_AT_REST, spec.detail, index);
}

/** How far along its coming on the letter taking this turn is, from 0 to 1. */
function progress(turn: number, sinceMs: number, timing: LetterTiming): number {
  const into = sinceMs - turn * timing.staggerMs;
  if (timing.durationMs <= 0) return into >= 0 ? 1 : 0;
  return clamp(into / timing.durationMs, 0, 1);
}

/** Where a letter stands as its motion has it, before it leans or goes off. */
function poseComingOn(
  spec: LetterSpec,
  index: number,
  turn: number,
  since: number,
  comingOn: number,
  sizePx: number
): LetterPose {
  switch (spec.motion) {
    case null:
      return LETTER_AT_REST;
    case 'wave': {
      const phase = ((since - turn * spec.timing.staggerMs) / spec.timing.durationMs) * Math.PI * 2;
      return { ...LETTER_AT_REST, dy: -Math.sin(phase) * 0.12 * sizePx };
    }
    case 'shake': {
      const tick = Math.floor(since / 50);
      return {
        ...LETTER_AT_REST,
        dx: (jitter(index, tick) - 0.5) * 0.12 * sizePx,
        dy: (jitter(index + 0.5, tick) - 0.5) * 0.12 * sizePx,
        rotateDeg: (jitter(index, tick + 0.5) - 0.5) * 8,
      };
    }
    default:
      return poseAlongEntrance(spec, comingOn, sizePx);
  }
}

/** Where a letter of a motion that settles stands, `t` of the way through coming on. */
function poseAlongEntrance(spec: LetterSpec, t: number, sizePx: number): LetterPose {
  switch (spec.motion) {
    case 'type':
      return { ...LETTER_AT_REST, opacity: t >= 1 ? 1 : 0 };
    case 'fade':
      return { ...LETTER_AT_REST, opacity: t };
    case 'pop': {
      const along = (1 - t) * reachOf(spec.detail, POP_REACH) * sizePx;
      return {
        ...LETTER_AT_REST,
        ...travelled(spec.detail.dir, along),
        scale: t >= 1 ? 1 : Math.max(0, backOut(t)),
        opacity: Math.min(1, t * 3),
      };
    }
    case 'slide': {
      const along = (1 - t) ** 3 * reachOf(spec.detail, SLIDE_REACH) * sizePx;
      return { ...LETTER_AT_REST, ...travelled(spec.detail.dir, along), opacity: t };
    }
    case 'custom':
      return t >= 1 ? LETTER_AT_REST : freelyOn(spec.detail, easingAt(spec.detail.curve, t), sizePx);
    default:
      return LETTER_AT_REST;
  }
}

/** Where a letter coming on freely stands, `eased` of the way from where it starts to where it rests. */
function freelyOn(detail: LetterDetail, eased: number, sizePx: number): LetterPose {
  const left = 1 - eased;
  return {
    dx: detail.fromX * sizePx * left,
    dy: detail.fromY * sizePx * left,
    rotateDeg: detail.fromRotate * left,
    scale: 1 + (detail.fromScale - 1) * left,
    opacity: clamp01(1 + (detail.fromOpacity / 100 - 1) * left),
    blurPx: Math.max(0, detail.fromBlur * left),
  };
}

/** How far a letter travels, as a share of its size: what the layer sets, or the motion's own. */
function reachOf(detail: LetterDetail, own: number): number {
  return detail.dist > 0 ? detail.dist / 100 : own;
}

/** How far from where it rests a letter `along` short of its end stands, travelling `dir`. */
function travelled(dir: LetterDirection, along: number): { dx: number; dy: number } {
  switch (dir) {
    case 'down':
      return { dx: 0, dy: -along };
    case 'left':
      return { dx: along, dy: 0 };
    case 'right':
      return { dx: -along, dy: 0 };
    default:
      return { dx: 0, dy: along };
  }
}

/**
 * The pose with the letter's going off laid over it. Each goes off in the turn it came on in, the
 * last of them gone as its layer goes; where they cannot all go a stagger apart in that time, the
 * stagger of their going off closes up, never that of their coming on.
 */
function goingOff(pose: LetterPose, run: LetterRun, turn: number, since: number, comingOn: number): LetterPose {
  const { detail, motion } = run.spec;
  if (detail.exit === 'none') return pose;
  const out = goneBy(run, turn, since);
  if (out <= 0) return pose;
  const fading = { ...pose, opacity: pose.opacity * (1 - out) };
  switch (detail.exit) {
    case 'fade':
      return fading;
    case 'shrink':
      return { ...pose, scale: pose.scale * (1 - out), opacity: out >= 1 ? 0 : pose.opacity };
    case 'rise':
      return { ...fading, dy: pose.dy - out * reachOf(detail, RISE_REACH) * run.sizePx };
    case 'back':
      if (goesAtOnce(motion)) return out >= 1 ? { ...pose, opacity: 0 } : pose;
      if (motion === 'fade' || motion === 'pop' || motion === 'slide' || motion === 'custom') {
        return poseAlongEntrance(run.spec, Math.min(comingOn, 1 - out), run.sizePx);
      }
      return fading;
  }
}

/**
 * Whether a letter going back the way it came goes at the end of its going off, all at once: a typed
 * letter goes as it came, and a decoding one turns back to scrambled glyphs before it goes.
 */
function goesAtOnce(motion: LetterMotion | null): boolean {
  return motion === 'type' || motion === 'decode';
}

/** How far along its going off the letter taking this turn is, from 0 to 1. */
function goneBy(run: LetterRun, turn: number, since: number): number {
  const off = goingOffSpan(run, turn);
  if (off.ms <= 0) return since >= off.fromMs ? 1 : 0;
  return clamp((since - off.fromMs) / off.ms, 0, 1);
}

/** When the letter taking this turn starts going off, and how long it takes, in ms after its layer came on. */
function goingOffSpan(run: LetterRun, turn: number): { fromMs: number; ms: number } {
  const onScreen = Math.max(0, run.onScreenMs);
  const exitMs = Math.min(run.spec.detail.exitMs > 0 ? run.spec.detail.exitMs : EXIT_MS, onScreen);
  const stagger = run.spec.timing.staggerMs > 0 ? run.spec.timing.staggerMs : EXIT_STAGGER_MS;
  const last = Math.max(0, run.count - 1);
  const step = last > 0 ? Math.min(stagger, (onScreen - exitMs) / last) : 0;
  return { fromMs: onScreen - exitMs - (last - turn) * step, ms: exitMs };
}

/** The pose leaned as the layer says: every letter the same way, or each the other way from the one before. */
function leaning(pose: LetterPose, detail: LetterDetail, index: number): LetterPose {
  if (detail.tilt === 0) return pose;
  const lean = detail.tiltMode === 'uniform' || index % 2 === 1 ? detail.tilt : -detail.tilt;
  return { ...pose, rotateDeg: pose.rotateDeg + lean };
}

/** Overshoots a little before settling, as a thing popped into place does. */
function backOut(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
}

/** A number from 0 to 1 that looks random but is the same for the same two numbers anywhere. */
function jitter(a: number, b: number): number {
  const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** The pose written as a CSS transform, about the letter's own middle. */
export function letterTransform(pose: LetterPose): string {
  return `translate(${round(pose.dx)}px, ${round(pose.dy)}px) rotate(${round(pose.rotateDeg)}deg) scale(${round(pose.scale)})`;
}

/** How soft the pose is, written as a CSS filter. */
export function letterFilter(pose: LetterPose): string {
  return `blur(${round(pose.blurPx)}px)`;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * One keyframe of a letter: where on the scene's clock, as a share of it, and how it stands. Only a
 * letter that is soft at some moment carries a filter, and then in every one of its frames.
 */
export interface LetterFrame {
  readonly offset: number;
  readonly transform: string;
  readonly opacity: number;
  readonly filter?: string;
}

/** How many steps a letter's coming on, and its going off, is cut into. */
const ENTRANCE_STEPS = 8;
/** How long a step of a letter coming on freely lasts at the least, and how many steps it may be cut into. */
const FREE_STEP_MS = 25;
const FREE_STEPS_MAX = 24;
/** How often a letter that keeps moving is sampled, at the most. */
const MOVING_STEP_MS = 40;

/**
 * The keyframes of the letter at `index`, in reading order, across a whole scene of `sceneMs`, for
 * a layer on screen from `startMs` to `endMs`. Its coming on and its going off are cut finely, with
 * their first and last moments always among the frames; a letter that keeps moving is sampled
 * through the layer's time on screen. A letter is given no more than about `budget` frames.
 */
export function letterFrames(
  run: LetterRun,
  index: number,
  window: { readonly startMs: number; readonly endMs: number },
  sceneMs: number,
  budget = 240
): LetterFrame[] {
  if (sceneMs <= 0) return [];
  const { startMs, endMs } = window;
  const { spec } = run;
  const turn = letterTurnOf(index, run.count, spec.detail.order);
  const leaves = spec.detail.exit !== 'none';
  const times = new Set<number>([0, startMs, endMs, sceneMs]);

  if (spec.motion && letterMotionKeepsMoving(spec.motion)) {
    const samples = leaves ? Math.max(1, budget - ENTRANCE_STEPS - 2) : budget;
    const step = Math.max(MOVING_STEP_MS, (endMs - startMs) / Math.max(1, samples));
    for (let at = startMs; at <= endMs; at += step) times.add(at);
  } else if (spec.motion && entranceMoves(spec.motion)) {
    const steps = entranceStepsOf(spec, budget);
    addStretch(times, startMs + turn * spec.timing.staggerMs, spec.timing.durationMs, steps);
  }
  if (leaves) {
    const off = goingOffSpan(run, turn);
    const sudden = spec.detail.exit === 'back' && goesAtOnce(spec.motion);
    const steps = spec.detail.exit === 'back' ? entranceStepsOf(spec, budget) : ENTRANCE_STEPS;
    if (sudden) addStretch(times, startMs + off.fromMs + off.ms, 0, 0);
    else addStretch(times, startMs + off.fromMs, off.ms, steps);
  }

  const frames = [...times]
    .filter((at) => at >= 0 && at <= sceneMs)
    .sort((a, b) => a - b)
    .map((at) => ({ at, pose: letterPoseAt(run, index, at - startMs) }));
  const soft = frames.some(({ pose }) => pose.blurPx > 0);
  return frames.map(({ at, pose }) => {
    const frame = { offset: at / sceneMs, transform: letterTransform(pose), opacity: pose.opacity };
    return soft ? { ...frame, filter: letterFilter(pose) } : frame;
  });
}

/**
 * Whether a letter moves or shows more of itself as it comes on: every motion that settles but
 * decoding, whose letters stand whole from the first and change only the glyph they show.
 */
function entranceMoves(motion: LetterMotion): boolean {
  return motion !== 'decode';
}

/** How many steps a letter's coming on is cut into: finer for a letter coming on freely, within its budget. */
function entranceStepsOf(spec: LetterSpec, budget: number): number {
  if (spec.motion !== 'custom') return ENTRANCE_STEPS;
  const most = Math.max(ENTRANCE_STEPS, Math.min(FREE_STEPS_MAX, Math.floor(budget / 3)));
  return clamp(Math.round(spec.timing.durationMs / FREE_STEP_MS), ENTRANCE_STEPS, most);
}

/** The moments of a stretch from `fromMs` lasting `ms`, cut into `steps`; a jump where it takes no time. */
function addStretch(times: Set<number>, fromMs: number, ms: number, steps: number): void {
  if (ms <= 0) {
    times.add(fromMs - 0.5);
    times.add(fromMs);
    return;
  }
  for (let step = 0; step <= steps; step++) times.add(fromMs + (step * ms) / steps);
}
