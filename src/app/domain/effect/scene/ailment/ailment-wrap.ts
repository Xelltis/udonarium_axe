import { type CurseLook } from '@axe/domain/effect/ailment-looks';
import { type Afflicted, INK } from '@axe/domain/effect/scene/ailment/ailment-parts';
import { outCubic, type Staged, within } from '@axe/domain/effect/scene/choreography';
import { mixColor } from '@axe/domain/effect/scene/effect-ramp';
import type { EffectBlend } from '@axe/domain/effect/scene/effect-scene';
import { type Point } from '@axe/domain/effect/scene/parts';

/*
 * What every state wraps the body of a piece in: sheets of its colour wound up round it from its feet
 * to over its head, each hard along its foot and torn into strands over it, turning as they climb, so
 * that a state is seen on the whole of the piece rather than told by the sign beside it alone. Each
 * state winds its own: a sleep drifts, a confusion whips round the head, a fear closes in black.
 */

/** How a state winds about the body. Lengths are in cells. */
interface WrapLook {
  readonly sheets: number;
  /** How far round the body each sheet winds, in radians, and how fast it turns, in radians a second. */
  readonly winds: number;
  readonly turns: number;
  /** From where up the body to where the sheets run, as shares of its height, and how far out they lie at each. */
  readonly from: number;
  readonly to: number;
  readonly out: readonly [low: number, high: number];
  /** How deep each sheet is. */
  readonly deep: number;
  readonly color: string;
  readonly core?: string;
  readonly alpha: number;
  readonly blend?: EffectBlend;
  readonly torn: number;
  readonly soft?: number;
  /** How white its hard edge is. */
  readonly white?: number;
}

const STEPS = 22;
/** How long the sheets take to wind up the body, in seconds, and how far they swell at each beat. */
const WINDS_UP_S = 0.45;
const SWELLS = 0.12;

/** What each state winds about the body, or null for one that lays hold of it some other way. */
function wrapOf(look: CurseLook, a: Afflicted): WrapLook | null {
  const pale = mixColor(a.light, '#ffffff', 0.5);
  switch (look) {
    case 'poison':
      return {
        sheets: 4,
        winds: 2.6,
        turns: 2.2,
        from: 0,
        to: 1.25,
        out: [0.62, 0.34],
        deep: 0.68,
        color: mixColor(a.dark, INK, 0.2),
        core: a.light,
        alpha: 0.92,
        torn: 0.35,
        white: 0,
      };
    case 'bleed':
      return {
        sheets: 3,
        winds: 2.4,
        turns: -3.4,
        from: 0.05,
        to: 0.95,
        out: [0.66, 0.36],
        deep: 0.46,
        color: mixColor(a.dark, INK, 0.25),
        core: a.light,
        alpha: 0.95,
        torn: 0.3,
        white: 0,
      };
    case 'burn':
      return {
        sheets: 5,
        winds: 2,
        turns: 3.2,
        from: 0,
        to: 1.2,
        out: [0.56, 0.24],
        deep: 0.84,
        color: a.ramp[2],
        core: a.ramp[4],
        alpha: 0.94,
        torn: 0.3,
        white: 0.4,
      };
    case 'sleep':
      return {
        sheets: 3,
        winds: 3.4,
        turns: 0.7,
        from: 0.05,
        to: 1.1,
        out: [0.78, 0.46],
        deep: 0.84,
        color: a.hue,
        core: pale,
        alpha: 0.9,
        torn: 0.22,
        soft: 0.4,
        white: 0,
      };
    case 'confuse':
      return {
        sheets: 3,
        winds: 4.4,
        turns: 6.4,
        from: 0.55,
        to: 1.2,
        out: [0.5, 0.72],
        deep: 0.41,
        color: a.hue,
        core: a.light,
        alpha: 0.9,
        torn: 0.3,
        white: 0.4,
      };
    case 'charm':
      return {
        sheets: 3,
        winds: 4.2,
        turns: 1.8,
        from: 0,
        to: 1.2,
        out: [0.72, 0.42],
        deep: 0.46,
        color: a.light,
        core: pale,
        alpha: 0.88,
        torn: 0.26,
        white: 0.4,
      };
    case 'fear':
      return {
        sheets: 6,
        winds: 1.7,
        turns: -1.3,
        from: 0,
        to: 1.35,
        out: [0.8, 0.3],
        deep: 1.01,
        color: '#07050d',
        core: mixColor(a.dark, a.light, 0.2),
        alpha: 0.94,
        torn: 0.38,
        white: 0,
      };
    case 'blind':
      return {
        sheets: 4,
        winds: 4.6,
        turns: 2.2,
        from: 0.62,
        to: 1.12,
        out: [0.52, 0.4],
        deep: 0.72,
        color: '#040207',
        core: '#1f1a28',
        alpha: 0.96,
        torn: 0.12,
        soft: 0.35,
        white: 0,
      };
    case 'silence':
      return {
        sheets: 2,
        winds: 5.4,
        turns: 1.6,
        from: 0.3,
        to: 0.85,
        out: [0.62, 0.52],
        deep: 0.32,
        color: a.hue,
        core: pale,
        alpha: 0.9,
        torn: 0.22,
        white: 0.6,
      };
    case 'slow':
      return {
        sheets: 3,
        winds: 5.2,
        turns: 0.35,
        from: 0.02,
        to: 0.95,
        out: [0.74, 0.52],
        deep: 0.35,
        color: mixColor(a.dark, a.light, 0.35),
        core: a.light,
        alpha: 0.88,
        torn: 0.2,
        white: 0.2,
      };
    case 'curse':
      return {
        sheets: 6,
        winds: 2.3,
        turns: 1.5,
        from: 0,
        to: 1.5,
        out: [0.86, 0.3],
        deep: 0.94,
        color: '#12061f',
        core: a.ramp[2],
        alpha: 0.95,
        torn: 0.36,
        white: 0,
      };
    default:
      return null;
  }
}

/** Winds what a state wraps the body in; nothing for a state that lays hold of it some other way. See the head of this file. */
export function wrapBody(drawn: Staged, a: Afflicted, look: CurseLook): void {
  const wrap = wrapOf(look, a);
  if (!wrap || a.shown <= 0) return;
  const wound = outCubic(within(a.t, 0, WINDS_UP_S));
  const swells = 1 + SWELLS * a.pulse;
  const leaving = 1 - a.shown;
  const widest = Math.max(1, a.cell * wrap.deep);
  const shares = Array.from({ length: STEPS + 1 }, (_unused, index) => index / STEPS);
  for (let sheet = 0; sheet < wrap.sheets; sheet++) {
    const starts = (sheet / wrap.sheets) * Math.PI * 2 + a.stage.seed + a.t * wrap.turns;
    const climbs = (sheet % 2) * 0.08;
    const points: Point[] = [];
    const widths: number[] = [];
    const lies: Point[] = [];
    for (const share of shares) {
      const turn = starts + share * wrap.winds * wound;
      const up = wrap.from + climbs + (wrap.to - wrap.from) * share * wound;
      const out = a.cell * (wrap.out[0] + (wrap.out[1] - wrap.out[0]) * share) * swells;
      const width = a.cell * wrap.deep * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + share * 0.94)), 0.7);
      const way = { x: Math.cos(turn) * LEANS, y: Math.sin(turn) * LEANS, z: -Math.sqrt(1 - LEANS * LEANS) };
      points.push({
        x: a.foot.x + Math.cos(turn) * out - (way.x * width) / 2,
        y: a.foot.y + Math.sin(turn) * out - (way.y * width) / 2,
        z: a.foot.z + a.tall * up - (way.z * width) / 2 + a.cell * 0.04,
      });
      widths.push(width);
      lies.push(way);
    }
    drawn.ribbons.push({
      points,
      widths,
      lies,
      color: wrap.color,
      core: wrap.core,
      alpha: wrap.alpha * Math.min(1, a.shown * 1.4),
      alphas: shares.map((share) => Math.min(1, share * 7, (1 - share) * 4)),
      blend: wrap.blend ?? 'color',
      torn: Math.min(1, wrap.torn + 0.45 * leaving),
      soft: wrap.soft,
      white: wrap.white,
      flowed: a.t * 1.6 * Math.sign(wrap.turns) + sheet * 4.3 + (a.cell * wrap.out[0]) / widest,
    });
  }
}

/** How far a sheet leans out from upright, as the cosine of its tilt off the floor. */
const LEANS = 0.42;
