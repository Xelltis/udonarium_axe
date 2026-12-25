import { flowingMote } from '@axe/domain/effect/scene/breath/breath-draw';
import { type Staged } from '@axe/domain/effect/scene/choreography';
import { mixColor } from '@axe/domain/effect/scene/effect-ramp';
import { seededRun } from '@axe/domain/effect/scene/effect-sim';
import { type Flame, layFlames } from '@axe/domain/effect/scene/fire/fire-body';
import { type AuraTones } from '@axe/domain/effect/scene/holy/aura-parts';
import { glow, haze, type Point } from '@axe/domain/effect/scene/parts';

/*
 * The blaze of an aura of fighting spirit: tongues of it standing close about the body of a piece and
 * licking straight up past its head, each a band that wavers as it climbs, torn at its edges by a
 * pattern that runs up it fast, laid in sheets as one body: a dark rim, its full deep colour, gold
 * within and a heart of light. They are drawn by halves, so those behind the piece stand in full and
 * those before it are thin enough to see it through. Tongues break off their tips and rise burning
 * over its head, and sparks are flung up out of it as it bursts.
 *
 * Every length here is in table pixels.
 */

/** One tongue of the blaze. */
interface Tongue {
  readonly turn: number;
  readonly out: number;
  readonly tall: number;
  readonly wide: number;
  readonly phase: number;
}

/** How a blaze stands at a moment: about what, how tall it reaches over the floor, how wide its tongues are and how fierce it is. */
export interface Blaze {
  readonly foot: Point;
  readonly cell: number;
  /** How far out from the middle of the piece its tongues are rooted. */
  readonly out: number;
  readonly tall: number;
  readonly wide: number;
  /** How many tongues it is made of. */
  readonly tongues: number;
  /** How much of it is seen, from nothing to 1. */
  readonly alpha: number;
  readonly seconds: number;
  readonly seed: number;
}

/** How much wider than its tongues their flames are, and how much of them is seen, so the piece shows through its own blaze. */
const TONGUES_WIDE = 1.35;
const FLAMES_SEEN = 0.42;
/** How many sheets of force wind up round it at once. */
const STRANDS = 4;
/** How fast the pattern runs up the tongues, in widths a second. */
const RUNS_UP = 7;

/** The tones a blaze is laid in: the aura's own, its rim taken towards its shadow and its body towards its rim, so it burns deep. */
function blazeTonesOf(tones: AuraTones): AuraTones & { readonly deep: string } {
  return {
    ...tones,
    rim: mixColor(tones.rim, tones.shade, 0.2),
    deep: mixColor(tones.body, tones.rim, 0.45),
  };
}
/** How many tongues break off the tips at once, and how long one burns as it rises, in seconds. */
const BREAKING_OFF = 9;
const BREAKS_OFF_S = 0.55;

/** The tongues of a blaze at a moment: rooted in a ring about the piece, each of its own height, flickering. */
function tonguesOf(blaze: Blaze): Tongue[] {
  const next = seededRun(blaze.seed * 23 + 5);
  return Array.from({ length: blaze.tongues }, (_unused, index) => {
    const phase = next() * 6.28;
    const flicker =
      0.78 + 0.14 * Math.sin(blaze.seconds * 13 + phase) + 0.08 * Math.sin(blaze.seconds * 29 + phase * 2);
    const inner = index % 3 === 2;
    return {
      turn: (index / blaze.tongues) * Math.PI * 2 + next() * 0.4,
      out: blaze.out * (inner ? 0.55 : 0.9 + 0.2 * next()),
      tall: blaze.tall * (inner ? 1 : 0.6 + 0.35 * next()) * flicker,
      wide: blaze.wide * (inner ? 0.85 : 0.8 + 0.4 * next()),
      phase,
    };
  });
}

/**
 * Lays the tongues of a blaze as one fire of its own colours: rooted in a ring about the piece, those
 * beyond it hidden by it, and sheets of it torn into strands winding up round them.
 */
export function layBlaze(drawn: Staged, blaze: Blaze, aura: AuraTones): void {
  if (blaze.alpha <= 0.01) return;
  const tones = blazeTonesOf(aura);
  const { foot, seconds: t, cell } = blaze;
  const tongues = tonguesOf(blaze);
  const ramp = [tones.shade, tones.rim, tones.body, tones.gold, tones.gold, tones.pale, '#ffffff'];
  const flames = tongues.map((tongue, index): Flame => ({
    shape: 'lick',
    at: {
      x: foot.x + Math.cos(tongue.turn) * tongue.out,
      y: foot.y + Math.sin(tongue.turn) * tongue.out,
      z: foot.z + cell * 0.04,
    },
    heading: {
      x: -Math.cos(tongue.turn) * 0.14 + 0.1 * Math.sin(t * 6.1 + tongue.phase),
      y: -Math.sin(tongue.turn) * 0.14 + 0.1 * Math.cos(t * 5.3 + tongue.phase),
      z: 1,
    },
    wide: tongue.wide * TONGUES_WIDE,
    long: tongue.tall,
    heat: index % 3 === 2 ? 0.8 : 0.62,
    flowed: t * RUNS_UP * 0.8 + tongue.phase * 3,
    variant: tongue.phase,
    alpha: blaze.alpha * FLAMES_SEEN,
  }));
  layFlames(drawn, flames, ramp, { forward: cell * 0.1, exact: true });
  layStrands(drawn, blaze, tones);
  layBreakingOff(drawn, blaze, tongues, tones);
}

/** Sheets of force winding up round a blaze, hard along their foot and torn into strands over it. */
function layStrands(drawn: Staged, blaze: Blaze, tones: AuraTones): void {
  const { foot, seconds: t, cell } = blaze;
  const steps = 18;
  const shares = Array.from({ length: steps + 1 }, (_unused, index) => index / steps);
  for (let sheet = 0; sheet < STRANDS; sheet++) {
    const climb = (t * 1.1 + sheet / STRANDS) % 1;
    const starts = (sheet / STRANDS) * Math.PI * 2 + blaze.seed + t * 3.4;
    const width = cell * 0.5;
    const out = blaze.out * (2 - 0.7 * climb) + cell * 0.12;
    const turns = shares.map((share) => starts + share * 3.4);
    const lies = turns.map((turn) => ({ x: Math.cos(turn) * 0.4, y: Math.sin(turn) * 0.4, z: -0.917 }));
    drawn.ribbons.push({
      points: turns.map((turn, index) => ({
        x: foot.x + Math.cos(turn) * out - (lies[index].x * width) / 2,
        y: foot.y + Math.sin(turn) * out - (lies[index].y * width) / 2,
        z: foot.z + blaze.tall * (0.7 * climb + 0.12 * shares[index]) + width / 2,
      })),
      widths: shares.map((share) => width * Math.pow(Math.sin(Math.PI * share), 0.6)),
      lies,
      color: tones.body,
      core: tones.gold,
      alpha: blaze.alpha * Math.min(1, climb * 5, (1 - climb) * 2.5),
      blend: 'color',
      torn: 0.36 + 0.3 * climb,
      white: 0.35,
      flowed: t * 3 + sheet * 5,
    });
  }
}

/** Tongues broken off the tips of a blaze, each rising over the piece as it burns out, a dark rim under its colour. */
function layBreakingOff(drawn: Staged, blaze: Blaze, tongues: readonly Tongue[], tones: AuraTones): void {
  const { foot, cell, seconds: t } = blaze;
  const next = seededRun(blaze.seed * 41 + 9);
  for (let index = 0; index < BREAKING_OFF; index++) {
    const from = tongues[index % tongues.length];
    const phase = next();
    const age = ((t / BREAKS_OFF_S + phase) % 1) * BREAKS_OFF_S;
    const share = age / BREAKS_OFF_S;
    const wide = blaze.wide * (0.75 - 0.5 * share);
    const at = {
      x: foot.x + Math.cos(from.turn) * from.out * 0.6,
      y: foot.y + Math.sin(from.turn) * from.out * 0.6,
      z: foot.z + from.tall * 0.8 + cell * 2.2 * age,
    };
    const up = { x: Math.sin(t * 4 + index) * 0.2, y: 0, z: 1 };
    const paint = {
      alpha: blaze.alpha * Math.min(1, share * 8) * (1 - share),
      forward: cell * 0.3,
      variant: index * 1.7,
    };
    drawn.motes.push(
      flowingMote('lick', at, up, wide * 1.3, wide * 2.6, t * 6 + index, { ...paint, color: tones.shade }),
      flowingMote('lick', at, up, wide, wide * 2.3, t * 6 + index, { ...paint, color: tones.rim, core: tones.gold })
    );
  }
}

/**
 * Sparks flung up and out of a blaze as it bursts, `since` seconds after: white as they leave, cooling
 * to its gold and its colour, slowed and falling.
 */
export function layBurstSparks(
  drawn: Staged,
  foot: Point,
  cell: number,
  since: number,
  count: number,
  seed: number,
  tones: AuraTones
): void {
  if (since < 0 || since >= 0.6) return;
  const next = seededRun(seed * 31 + 17);
  for (let index = 0; index < count; index++) {
    const turn = next() * Math.PI * 2;
    const fast = cell * (2.5 + next() * 4);
    const up = cell * (4 + next() * 5);
    const life = 0.3 + next() * 0.3;
    if (since >= life) continue;
    const age = since / life;
    const slowed = Math.exp(-2.5 * since);
    const gone = (fast * (1 - slowed)) / 2.5;
    const at = {
      x: foot.x + Math.cos(turn) * (cell * 0.35 + gone),
      y: foot.y + Math.sin(turn) * (cell * 0.35 + gone),
      z: foot.z + cell * 0.3 + up * since - 6.5 * cell * since * since,
    };
    const velocity = {
      x: Math.cos(turn) * fast * slowed,
      y: Math.sin(turn) * fast * slowed,
      z: up - 13 * cell * since,
    };
    drawn.motes.push(
      { ...haze(at, cell * 0.14, tones.rim, 1 - age, cell * 0.3), shape: 'spark', velocity, trail: 0.05 },
      {
        ...glow(at, cell * 0.09, age < 0.35 ? '#ffffff' : tones.gold, 1 - age * age, cell * 0.3 + 1),
        shape: 'spark',
        velocity,
        trail: 0.04,
      }
    );
  }
}
