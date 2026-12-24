import { type BreathAxis, type BreathCone, coneWidthAt } from '@axe/domain/effect/scene/breath/breath-cone';
import { type BreathElement } from '@axe/domain/effect/scene/breath/breath-looks';
import { type Staged } from '@axe/domain/effect/scene/choreography';
import { mixColor } from '@axe/domain/effect/scene/effect-ramp';
import { type EffectBlend } from '@axe/domain/effect/scene/effect-scene';
import { type Point } from '@axe/domain/effect/scene/parts';

/*
 * The strands of a breath: sheets of its element drawn out down the whole of the cone and wound about
 * its axis, each with its edge on the outside of the cone and torn into long strands within, which run
 * down it as fast as the stream. They are what a breath is seen to be blown by: a wind screws its way
 * down the cone, sand is driven round it, and light goes out in rays that hardly turn at all.
 */

/** How the strands of an element are wound. */
interface StrandLook {
  /** How many sheets there are, and how far each winds about the axis down the whole of the cone, in radians. */
  readonly sheets: number;
  readonly winds: number;
  /** How fast the whole of them turns about the axis, in radians a second. */
  readonly turns: number;
  /** How far out of the axis its edge lies, and how deep in from there it reaches, as shares of the cone's half width. */
  readonly out: number;
  readonly deep: number;
  readonly color: string;
  readonly core?: string;
  readonly alpha: number;
  readonly blend: EffectBlend;
  /** How far it is torn at the mouth and at its far end. */
  readonly torn: readonly [near: number, far: number];
  readonly soft?: number;
  /** How white its outer edge is. */
  readonly white: number;
}

const STEPS = 26;
/** How flat the strands are wound, as a share of how wide: a breath spreads over the floor more than it stands up. */
const FLATTENED = 0.7;

/** The strands of an element, or null for one drawn without. */
function strandsOf(element: BreathElement, ramp: readonly string[]): StrandLook | null {
  switch (element) {
    case 'wind':
      return {
        sheets: 5,
        winds: 4.4,
        turns: 5,
        out: 1.05,
        deep: 0.95,
        color: mixColor(ramp[2], ramp[3], 0.3),
        core: '#ffffff',
        alpha: 0.92,
        blend: 'color',
        torn: [0.42, 0.74],
        white: 0.45,
      };
    case 'sand':
      return {
        sheets: 5,
        winds: 2.8,
        turns: 3,
        out: 1.25,
        deep: 1,
        color: mixColor(ramp[1], '#5c3a1a', 0.3),
        core: mixColor(ramp[3], '#ffffff', 0.15),
        alpha: 0.95,
        blend: 'color',
        torn: [0.4, 0.74],
        white: 0,
      };
    case 'ice':
      return {
        sheets: 5,
        winds: 1.6,
        turns: 1.4,
        out: 1.15,
        deep: 1.05,
        color: ramp[2],
        core: mixColor(ramp[4], '#ffffff', 0.6),
        alpha: 0.95,
        blend: 'color',
        torn: [0.4, 0.72],
        white: 0.35,
      };
    case 'poison':
      return {
        sheets: 4,
        winds: 2,
        turns: 1.8,
        out: 1.2,
        deep: 1,
        color: mixColor(ramp[1], '#07030c', 0.25),
        core: '#a6d94a',
        alpha: 0.95,
        blend: 'color',
        torn: [0.38, 0.72],
        white: 0,
      };
    case 'holy':
      return {
        sheets: 7,
        winds: 0.5,
        turns: 0.5,
        out: 1.1,
        deep: 0.9,
        color: ramp[3],
        core: '#ffffff',
        alpha: 0.8,
        blend: 'light',
        torn: [0.4, 0.8],
        white: 0.5,
        soft: 0.5,
      };
    default:
      return null;
  }
}

/** The strands of a breath as they are at a moment. */
export interface StrandPose {
  readonly cone: BreathCone;
  readonly axis: BreathAxis;
  readonly axisAt: (along: number) => Point;
  /** From where to where along the cone there is any of the stream, in table pixels. */
  readonly tail: number;
  readonly front: number;
  /** How fast the stream runs, in table pixels a second. */
  readonly pace: number;
  readonly seconds: number;
  readonly strength: number;
  readonly seed: number;
}

/** Lays the strands of an element's breath; nothing for an element drawn without. See the head of this file. */
export function drawStrands(drawn: Staged, element: BreathElement, ramp: readonly string[], pose: StrandPose): void {
  const look = strandsOf(element, ramp);
  const { cone, axis, axisAt, tail, front } = pose;
  const long = front - tail;
  if (!look || pose.strength <= 0.02 || long < 4) return;
  const shares = Array.from({ length: STEPS + 1 }, (_unused, index) => index / STEPS);
  const widest = Math.max(1, (coneWidthAt(cone, front) / 2) * look.out * look.deep);
  for (let sheet = 0; sheet < look.sheets; sheet++) {
    const from = (sheet / look.sheets) * Math.PI * 2 + pose.seed + pose.seconds * look.turns;
    const points: Point[] = [];
    const widths: number[] = [];
    const lies: Point[] = [];
    for (const share of shares) {
      const along = tail + long * share;
      const round = from + (along / cone.ends) * look.winds;
      const flutter = 1 + 0.08 * Math.sin(along * 0.05 - pose.seconds * 21 + sheet * 1.9);
      const radius = (coneWidthAt(cone, along) / 2) * look.out * flutter;
      const across = Math.cos(round);
      const up = Math.sin(round) * FLATTENED;
      const size = Math.hypot(across, up) || 1;
      const way = {
        x: (axis.side.x * across + axis.lift.x * up) / size,
        y: (axis.side.y * across + axis.lift.y * up) / size,
        z: (axis.side.z * across + axis.lift.z * up) / size,
      };
      const width = radius * size * look.deep;
      const at = axisAt(along);
      const out = radius * size - width / 2;
      points.push({
        x: at.x + way.x * out,
        y: at.y + way.y * out,
        z: Math.max(cone.floorZ + 2, at.z + way.z * out),
      });
      widths.push(width);
      lies.push(way);
    }
    drawn.ribbons.push({
      points,
      widths,
      lies,
      color: look.color,
      core: look.core,
      alpha: look.alpha * Math.min(1, pose.strength * 1.5),
      alphas: shares.map((share) => Math.min(1, share * 8, (1 - share) * 5)),
      blend: look.blend,
      torn: shares.map((share) => look.torn[0] + (look.torn[1] - look.torn[0]) * share),
      soft: look.soft,
      white: look.white,
      flowed: (pose.seconds * pose.pace) / widest + sheet * 3.7,
      thins: true,
    });
  }
}
