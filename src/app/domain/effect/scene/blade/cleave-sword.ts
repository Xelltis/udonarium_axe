import type { BladeTones } from '@axe/domain/effect/scene/blade/blade-tones';
import type { CutFrame } from '@axe/domain/effect/scene/blade/slash-swing';
import type { Stage, Staged } from '@axe/domain/effect/scene/choreography';
import type { EffectRibbon } from '@axe/domain/effect/scene/effect-scene';
import { glow, type Point } from '@axe/domain/effect/scene/parts';

/*
 * The great blade of a cleave. It is raised high over the target, held from a little on its caster's
 * side and drawn back over that side, and brought down over the top: it turns about its hilt half way
 * round and more in an instant as its hilt drops, until it lies slanting down through the target with
 * its point buried in the ground just past it. The arc its point and its length sweep is left as a
 * fan, dark at its rim and the blade's colour within, white along the point's own path, and two
 * afterimages of the blade hang behind it as it falls.
 */

/** How long the blade is, in cells, and against how tall the target stands, at the least. */
const LENGTH_CELLS = 3.4;
const LENGTH_BY_TALL = 2.7;
/** Where along the blade, from its point, it is held. */
const HELD_AT = 0.86;
/** How far over the target's head it is held raised, and on its caster's side, in cells. */
const RAISED_OVER = 1;
const RAISED_ASIDE = 0.35;
/** How far back over its caster's side it is drawn as it is held raised, and further just before it falls, in radians from upright. */
const DRAWN_BACK = 0.4;
const PULLED_BACK = 0.3;
/** How steeply it lies once it is down, below level, in radians, and how far past the target its point is buried, in cells. */
const LIES = 0.87;
const BURIED_PAST = 0.5;
const BURIED_DEEP = 0;
/** How deep the fan its fall leaves is, in from the path of its point, as a share of its length. */
const FAN_WIDE = 0.62;
const FAN_STEPS = 24;
/** Where the light thrown off its edge lies on either side, by shares of its length: from its point, out from its middle, and how wide. */
const EDGE_LIT: readonly (readonly [share: number, out: number, wide: number])[] = [
  [0, 0.02, 0.04],
  [0.12, 0.11, 0.1],
  [0.4, 0.15, 0.12],
  [0.7, 0.16, 0.08],
];
/** Where along the blade, from its point, a glint sets out from towards its point. */
const GLINT_FROM = 0.72;
/** How far behind it, through its fall, each afterimage hangs. */
const GHOSTS_LAG = [0.22, 0.42];

/** Where the great blade of a cleave is held: as it is raised, as it lies once down, and the ways about it. */
export interface CleaveSword {
  readonly cell: number;
  readonly length: number;
  /** Its hilt held raised, and once it is down. */
  readonly raised: Point;
  readonly down: Point;
  /** Level and towards its caster, and up. */
  readonly toward: Point;
  /** How high the ground it strikes lies, which no light of it falls under. */
  readonly groundZ: number;
}

/** Where the blade of a cleave on a stage is held; see the head of this file. */
export function cleaveSwordOf(stage: Stage, frame: CutFrame): CleaveSword {
  const U = stage.cell;
  const length = Math.max(U * LENGTH_CELLS, stage.tall * LENGTH_BY_TALL);
  const top = stage.z + Math.max(stage.tall, U * 0.5);
  const { toward } = frame;
  const tip = {
    x: stage.x - toward.x * U * BURIED_PAST,
    y: stage.y - toward.y * U * BURIED_PAST,
    z: stage.groundZ - U * BURIED_DEEP,
  };
  const lies = pointing(toward, -Math.PI / 2 - LIES);
  const held = length * HELD_AT;
  return {
    cell: U,
    length,
    raised: {
      x: stage.x + toward.x * U * RAISED_ASIDE,
      y: stage.y + toward.y * U * RAISED_ASIDE,
      z: top + U * RAISED_OVER,
    },
    down: { x: tip.x - lies.x * held, y: tip.y - lies.y * held, z: tip.z - lies.z * held },
    toward,
    groundZ: stage.groundZ,
  };
}

/** The way a blade points turned a number of radians from upright towards its caster: below nothing, away. */
function pointing(toward: Point, turn: number): Point {
  return { x: toward.x * Math.sin(turn), y: toward.y * Math.sin(turn), z: Math.cos(turn) };
}

/** How the blade of a cleave is held at a moment: its hilt and the way its point lies, of length one. */
export interface CleaveHold {
  readonly hilt: Point;
  readonly way: Point;
}

/**
 * How the blade is held as it is raised: `risen` from below to high over the target, `drawn` from
 * upright back over its caster's side and on as it is pulled back before the fall, `tremble` its shiver.
 */
export function raisedHold(
  sword: CleaveSword,
  risen: number,
  drawn: number,
  pulled: number,
  tremble: number
): CleaveHold {
  const low = sword.cell * 0.6 * (1 - risen);
  return {
    hilt: { ...sword.raised, z: sword.raised.z - low },
    way: pointing(sword.toward, DRAWN_BACK * drawn + PULLED_BACK * pulled + tremble),
  };
}

/** How the blade is held `fallen` of the way through its fall, from 0 pulled back to 1 down: turned over the top as its hilt drops. */
export function fallenHold(sword: CleaveSword, fallen: number): CleaveHold {
  const from = DRAWN_BACK + PULLED_BACK;
  const to = -Math.PI / 2 - LIES;
  return {
    hilt: {
      x: sword.raised.x + (sword.down.x - sword.raised.x) * fallen,
      y: sword.raised.y + (sword.down.y - sword.raised.y) * fallen,
      z: sword.raised.z + (sword.down.z - sword.raised.z) * fallen,
    },
    way: pointing(sword.toward, from + (to - from) * fallen),
  };
}

/** A point of the blade held so, a share of its length from its point towards its pommel. */
export function upCleave(sword: CleaveSword, hold: CleaveHold, share: number): Point {
  const out = sword.length * (HELD_AT - share);
  return { x: hold.hilt.x + hold.way.x * out, y: hold.hilt.y + hold.way.y * out, z: hold.hilt.z + hold.way.z * out };
}

/** How the blade of a cleave is drawn at a moment: its steel, and the colours of the light about its edge. */
export interface CleaveLook {
  readonly ramp: readonly string[];
  readonly tones: BladeTones;
  readonly alpha: number;
  readonly formed: number;
  readonly glint: number;
  readonly forward: number;
}

/**
 * The blade held so: a great sword that is a slab of raw iron, its worn edge turned the way it falls, light only
 * as it forms, a glint running down it to its point and a little of its colour thrown off its edge.
 */
export function drawCleaveSword(
  drawn: Staged,
  sword: CleaveSword,
  hold: CleaveHold,
  look: CleaveLook,
  ghost = false
): void {
  if (look.alpha <= 0.01) return;
  const middle = upCleave(sword, hold, 0.5);
  const { x, y } = sword.toward;
  drawn.things.push({
    shape: 'greatsword',
    ...middle,
    size: sword.length * (0.6 + 0.4 * look.formed),
    way: hold.way,
    face: { x: -y, y: x, z: 0 },
    color: look.tones.body,
    alpha: look.alpha,
    alight: ghost ? 1 : 1 - look.formed,
    ghost,
  });
  if (ghost) return;
  if (look.glint > 0 && look.glint < 1) {
    const shine = Math.sin(Math.PI * look.glint);
    const at = upCleave(sword, hold, GLINT_FROM * (1 - look.glint));
    drawn.motes.push(glow(at, sword.length * 0.42 * shine, look.tones.pale, 0.8 * shine, look.forward), {
      ...glow(at, sword.length * 0.34 * shine, '#ffffff', shine, look.forward + 1),
      shape: 'star',
    });
  }
  const edge = { x: hold.way.z * x, y: hold.way.z * y, z: -(hold.way.x * x + hold.way.y * y) };
  for (const side of [1, -1]) {
    const beside = (share: number, out: number): Point => {
      const at = upCleave(sword, hold, share);
      const far = side * out * sword.length;
      return { x: at.x + edge.x * far, y: at.y + edge.y * far, z: Math.max(sword.groundZ, at.z + edge.z * far) };
    };
    drawn.ribbons.push({
      points: EDGE_LIT.map(([share, out]) => beside(share, out)),
      widths: EDGE_LIT.map(([, , wide]) => sword.length * wide),
      color: look.tones.glow,
      alpha: 0.2 * look.alpha,
      blend: 'light',
      soft: 1,
    });
  }
}

/** The afterimages of the blade hanging behind it `fallen` of the way through its fall. */
export function drawFallGhosts(drawn: Staged, sword: CleaveSword, fallen: number, look: CleaveLook): void {
  GHOSTS_LAG.forEach((lag, index) => {
    const behind = fallen - lag;
    if (behind <= 0) return;
    drawCleaveSword(
      drawn,
      sword,
      fallenHold(sword, behind),
      { ...look, alpha: look.alpha * (0.42 - 0.18 * index) },
      true
    );
  });
}

/**
 * The fan the fall leaves, from `tail` to `head` of the way through it: the air swept by the blade's
 * length, hard along the path of its point and torn into strands within, the more the further behind.
 */
export function drawFallFan(
  drawn: Staged,
  sword: CleaveSword,
  tail: number,
  head: number,
  tones: BladeTones,
  alpha: number
): void {
  if (head - tail < 0.02 || alpha <= 0.01) return;
  const shares = Array.from({ length: FAN_STEPS + 1 }, (_unused, index) => index / FAN_STEPS);
  const holds = shares.map((share) => fallenHold(sword, tail + (head - tail) * share));
  const lies = holds.map((hold) => hold.way);
  const sheet = (wider: number, look: Partial<EffectRibbon>): EffectRibbon => {
    const widths = shares.map((share) => sword.length * FAN_WIDE * Math.pow(share, 0.7) * wider);
    const points = holds.map((hold, index) => upCleave(sword, hold, widths[index] / 2 / sword.length));
    return { points, widths, lies, color: tones.body, alpha, blend: 'color', flowed: head * 3, ...look };
  };
  const torn = shares.map((share) => 0.2 + 0.5 * (1 - share) + 0.75 * (1 - alpha));
  drawn.ribbons.push(
    sheet(1.08, { color: tones.rim, torn: torn.map((share) => share - 0.05) }),
    sheet(1, { core: tones.pale, torn })
  );
}
