import { clamp } from '@axe/core/util/clamp';
import type { Staged } from '@axe/domain/effect/scene/choreography';
import { mixColor } from '@axe/domain/effect/scene/effect-ramp';
import { roundMote } from '@axe/domain/effect/scene/fire/fire-body';
import { acrossOf, floorMark, glow, hueOf, type Point, wayBetween } from '@axe/domain/effect/scene/parts';
import { layMissile } from '@axe/domain/effect/scene/shot/bodies';
import {
  aboutWay,
  detailOf,
  type FiredShot,
  leftAt,
  offsetBy,
  powerOf,
  reachOver,
  type ShotLook,
} from '@axe/domain/effect/scene/shot/shot-flight';
import { floorUnder, layDustKick, layHitFlash } from '@axe/domain/effect/scene/shot/shot-parts';

/*
 * A missile. It lights with a flash and kicks smoke back off the floor where it is launched; it
 * leaves slowly and gathers speed, its body with its fins, a flame streaming from its motor; and what
 * it is seen by is its trail, a thick rope of smoke left along the whole of the way it has come, lit
 * by the motor where it is new, swelling, curling and drifting up as it thins, and hanging there
 * after the missile has struck. The missiles of a swarm wind about their courses, each its own way,
 * and their trails braid.
 *
 * A cruise missile is one, and larger: it closes slowly, weaving, a red ring on the floor closing on
 * what it has found, and comes in fast at the last with its flame drawn out long behind it.
 */

/** How long the smoke of a trail hangs, of a single missile, of one of a swarm and of a cruise missile, in seconds. */
const TRAIL_S = { single: 1.6, swarm: 1.4, cruise: 2 } as const;
/** How many puffs the trail of a missile flying alone is laid in. */
const PUFFS = 26;
/** How far the missiles of a swarm wind off their courses, in cells, and how many turns they make. */
const WINDS_CELLS = 0.5;
const WINDS_TURNS = 1.4;
/** How fast a slim missile rolls as it flies, in radians a second, how hard a winged one leans into its turns, and how far out its wings reach, against its length. */
const ROLLS = 7;
const BANKS = 5;
const WING_REACH = 0.42;
/** How far behind the nose of a missile its smoke begins, against its length. */
const SMOKES_BEHIND = 1.25;
const SMOKE_NEW = '#f4f0ea';
const SMOKE_OLD = '#a39d97';
const SMOKE_UNDER = '#77716d';
const TARGETED = '#ff4a3a';

/** How far along its course a missile is at a share of the time it flies: slow as it leaves, fast as it comes in. */
function alongAt(share: number, cruise: boolean): number {
  return cruise ? 0.55 * share + 0.45 * share ** 3 : 0.35 * share + 0.65 * share * share;
}

/** Where a missile is at a share of its course: on it, or wound about it where it is one of a swarm. */
function courseOf(shot: FiredShot, cruise: boolean): (along: number) => Point {
  if (cruise || shot.shots <= 1) return shot.pathAt;
  const { way } = wayBetween(shot.from, shot.to);
  const hand = shot.index % 2 === 0 ? 1 : -1;
  return (along) => {
    const on = shot.pathAt(along);
    const out = shot.cell * WINDS_CELLS * Math.sin(Math.PI * along);
    const across = aboutWay(way, hand * along * Math.PI * 2 * WINDS_TURNS + shot.index * 2.4 + (shot.seed % 5));
    return { x: on.x + across.x * out, y: on.y + across.y * out, z: Math.max(shot.floorZ + 1, on.z + across.z * out) };
  };
}

/** Lays the trail a missile has left along its course by a moment: see the header. */
export function laySmokeTrail(
  drawn: Staged,
  trail: {
    readonly at: (share: number) => Point;
    /** How long ago the missile set out, how long it flies, and how long its smoke hangs, in seconds. */
    readonly since: number;
    readonly flies: number;
    readonly hangs: number;
    readonly cell: number;
    readonly floorZ: number;
    readonly puffs: number;
    /** How wide the trail is at its widest, in cells. */
    readonly wide: number;
    readonly seed: number;
    readonly left: number;
    readonly lit: string;
    /** Whether each puff is laid with its shade beneath it: all but those of a swarm, which are too many. */
    readonly full: boolean;
  },
  forward: number
): void {
  const { cell, since } = trail;
  const points: Point[] = [];
  const widths: number[] = [];
  const alphas: number[] = [];
  const steps = trail.puffs * 2;
  for (let step = 0; step <= steps; step++) {
    const share = step / steps;
    const age = (since - share * trail.flies) / trail.hangs;
    if (age < 0) break;
    if (age >= 1) continue;
    const on = trail.at(share);
    const curl = cell * trail.wide * 0.3 * age;
    const turn = share * 11 + trail.seed;
    const at = {
      x: on.x + Math.cos(turn) * curl + cell * 0.35 * age,
      y: on.y + Math.sin(turn * 1.3) * curl,
      z: Math.max(trail.floorZ + cell * 0.2, on.z + Math.sin(turn) * curl + cell * 0.7 * age * age),
    };
    const size = cell * trail.wide * (0.4 + 0.95 * age ** 0.7);
    const alpha = (1 - age) ** 0.9 * trail.left;
    const before = points[points.length - 1];
    if (!before || wayBetween(before, at).length > size * 0.45) {
      points.push(at);
      widths.push(size);
      alphas.push(alpha);
    }
    if (step % 2 === 0) continue;
    const fresh = Math.max(0, 1 - age / 0.12);
    const color = mixColor(mixColor(SMOKE_NEW, SMOKE_OLD, age), trail.lit, 0.6 * fresh);
    const rolls = { x: Math.cos(turn * 2.1), y: Math.sin(turn * 1.7), z: 0.6 };
    const paint = { color, alpha: alpha * (trail.full ? 0.75 : 0.5), variant: (step * 1.7 + trail.seed) % 6 };
    const wide = size * (1.05 + 0.3 * Math.sin(step * 2.3));
    drawn.motes.push(roundMote('billow', at, rolls, wide, wide * 1.15, since * 0.8 + step, paint, { forward }));
  }
  if (points.length < 2) return;
  const flowed = since * 0.6;
  const thick = trail.full ? 0.7 : 0.55;
  drawn.ribbons.push(
    { points, widths, alphas, color: SMOKE_UNDER, alpha: thick * 0.7, blend: 'color', soft: 1, torn: 0.5, flowed },
    {
      points: points.map((at, index) => ({ ...at, z: at.z + widths[index] * 0.14 })),
      widths: widths.map((width) => width * 0.8),
      alphas,
      color: SMOKE_NEW,
      alpha: thick,
      blend: 'color',
      soft: 0.9,
      torn: 0.6,
      flowed: flowed + 3,
    }
  );
}

/** How wide the flame of a motor is along it, from the bell to its end, against its widest. */
const FLAME_WIDE = [0.62, 0.86, 0.98, 1, 0.93, 0.8, 0.62, 0.36, 0] as const;
/** How many knots of light stand in the jet of a motor. */
const KNOTS = 4;

/**
 * Lays the flame of a missile's motor, blown from its bell at `tail` the way given: a jet white-hot down
 * its middle with knots of light standing in it, a flame of its colour torn about that and light thrown
 * round it. `size` is how long the missile is and `long` how many times its bell the jet reaches; none
 * of it goes under the floor.
 */
export function layMotorFlame(
  drawn: Staged,
  tail: Point,
  back: Point,
  size: number,
  long: number,
  t: number,
  salt: number,
  ramp: readonly string[],
  forward: number,
  floorZ: number
): void {
  const reach = reachOver(tail, back, size * long * 1.15, floorZ) / 1.15;
  drawn.motes.push(glow(tail, size * 0.75, ramp[4], 0.75, forward));
  if (reach < size * 0.16) return;
  const hue = hueOf(ramp);
  const flicker = 0.9 + 0.1 * Math.sin(t * 83 + salt * 2.1);
  const jet = (far: number, wide: number) => ({
    points: FLAME_WIDE.map((_wide, at) => offsetBy(tail, back, (reach * far * at) / (FLAME_WIDE.length - 1))),
    widths: FLAME_WIDE.map((share) => size * wide * share * flicker),
  });
  drawn.ribbons.push(
    { ...jet(1.15, 0.6), color: hue, alpha: 0.6, blend: 'light', soft: 1 },
    { ...jet(1, 0.27), color: hue, core: ramp[4], alpha: 0.95, blend: 'color', torn: 0.5, flowed: -t * 16 - salt },
    { ...jet(0.66, 0.15), color: ramp[5], core: '#ffffff', alpha: 1, blend: 'color', soft: 0.35 }
  );
  for (let knot = 0; knot < KNOTS; knot++) {
    const far = (knot + 0.6) / (KNOTS + 1);
    const at = offsetBy(tail, back, reach * 0.7 * far);
    const wide = size * 0.13 * (1 - 0.6 * far) * (0.85 + 0.15 * Math.sin(t * 97 + knot * 1.9 + salt));
    drawn.motes.push(glow(at, wide * 1.9, '#ffffff', 0.95 * (1 - 0.5 * far), forward + 1));
  }
}

/** How far a winged missile leans over into the turn it is making, a share of the way along its course, in radians. */
function bankOf(at: (share: number) => Point, share: number): number {
  const heading = (from: number) => wayBetween(at(from), at(Math.min(1, from + 0.03))).way;
  const now = heading(Math.max(0, share - 0.06));
  const next = heading(Math.min(0.97, share));
  return clamp((now.x * next.y - now.y * next.x) * BANKS, -1, 1);
}

/** The threads of vapour torn off the tips of a winged missile's wings, hanging a moment along the way it has come. */
function layWingVapour(
  drawn: Staged,
  at: (share: number) => Point,
  share: number,
  size: number,
  left: number,
  floorZ: number
): void {
  const steps = 10;
  for (const hand of [-1, 1]) {
    const points: Point[] = [];
    for (let step = 0; step <= steps; step++) {
      const was = share - step * 0.01;
      if (was <= 0.02) break;
      const { way } = wayBetween(at(was - 0.02), at(was));
      const { side, lift } = acrossOf(way);
      const bank = bankOf(at, was);
      const root = offsetBy(at(was), way, -size * 0.7);
      const out = offsetBy(root, side, hand * size * WING_REACH * Math.cos(bank));
      const tip = offsetBy(out, lift, -hand * size * WING_REACH * Math.sin(bank));
      points.push({ ...tip, z: Math.max(floorZ + 2, tip.z) });
    }
    if (points.length < 3) continue;
    drawn.ribbons.push({
      points,
      widths: points.map((_point, step) => size * 0.022 * (1 + step * 0.16)),
      alphas: points.map((_point, step) => 1 - step / points.length),
      color: '#ffffff',
      alpha: 0.75 * left,
      blend: 'color',
      soft: 0.6,
    });
  }
}

/** Draws one missile at a moment, a cruise missile or one that may be of a swarm. */
function drawMissile(drawn: Staged, shot: FiredShot, ramp: readonly string[], cruise: boolean): void {
  const { cell, seconds: t } = shot;
  const since = t - shot.launch;
  if (since < 0) return;
  const swarm = !cruise && shot.shots > 1;
  const power = powerOf(shot.grade);
  const detail = detailOf(shot.shots);
  const forward = cell * 0.4;
  const flies = Math.max(shot.lands - shot.launch, 0.02);
  const share = Math.min(1, since / flies);
  const course = courseOf(shot, cruise);
  const at = (time: number): Point => course(alongAt(time, cruise));
  const left = leftAt(shot);

  if (!swarm || shot.index % 3 === 0) {
    layHitFlash(
      drawn,
      shot.from,
      shot.floorZ,
      cell,
      since,
      0.14,
      (cruise ? 3 : 2) * power,
      ramp,
      shot.seed,
      forward,
      6
    );
    const back = wayBetween(shot.to, shot.from).way;
    const blown = offsetBy(floorUnder(shot.from, shot.floorZ), { x: back.x, y: back.y, z: 0 }, cell * 0.5);
    layDustKick(drawn, blown, cell, since, shot.seed + shot.index, (cruise ? 2.6 : 1.7) * power, forward, {
      color: '#d9d4cc',
      count: cruise ? 6 : 4,
      lastsS: cruise ? 1.2 : 0.8,
    });
  }

  const size = cell * (cruise ? 1.95 : swarm ? 1.1 : 1.45) * power;
  const paces = Math.max(cell, wayBetween(shot.from, shot.to).length) / flies;
  laySmokeTrail(
    drawn,
    {
      at,
      since: since - Math.min(flies * 0.3, (size * SMOKES_BEHIND) / paces),
      flies,
      hangs: cruise ? TRAIL_S.cruise : swarm ? TRAIL_S.swarm : TRAIL_S.single,
      cell,
      floorZ: shot.floorZ,
      puffs: Math.max(9, Math.round(PUFFS * (swarm ? detail * 1.5 : 1))),
      wide: (cruise ? 0.95 : swarm ? 0.7 : 0.8) * power,
      seed: shot.seed + shot.index * 3,
      left,
      lit: ramp[4],
      full: !swarm,
    },
    forward
  );

  if (cruise && share > 0.3 && share < 1) {
    const closing = (share - 0.3) / 0.7;
    const pulse = 0.6 + 0.4 * Math.sin(t * 24);
    const floor = floorUnder(shot.aim, shot.floorZ);
    drawn.floor.push(
      floorMark('sigil', floor, cell * (1.6 - closing * 0.9), 0.12, TARGETED, 0.8 * pulse, 'light', t * 0.9),
      floorMark('ring', floor, cell * (1.6 - closing * 0.9), 0.1, '#3a0a06', 0.5, 'color', 0),
      floorMark('ring', floor, cell * 0.28, 0.4, TARGETED, 0.9 * pulse, 'light', 0)
    );
  }

  if (share < 1) {
    const ahead = at(Math.min(1, share + 0.02));
    const behind = at(Math.max(0, share - 0.02));
    const { way, length } = wayBetween(behind, ahead);
    const speed = length / (flies * (Math.min(1, share + 0.02) - Math.max(0, share - 0.02)));
    const flown = at(share);
    const sunk = shot.floorZ + cell * 0.12 - (flown.z - Math.max(0, way.z) * size);
    const tip = sunk > 0 ? { ...flown, z: flown.z + sunk } : flown;
    const tail = offsetBy(tip, way, -size * 0.98);
    const back = { x: -way.x, y: -way.y, z: -way.z };
    const roll = cruise ? bankOf(at, share) : shot.index * 1.3 + since * ROLLS;
    layMotorFlame(
      drawn,
      tail,
      back,
      size,
      Math.min(1.5, 0.5 + speed / (cell * 26)),
      t,
      shot.index,
      ramp,
      forward,
      shot.floorZ
    );
    layMissile(drawn, cruise ? 'cruise' : 'missile', tip, way, size, roll, ramp);
    if (cruise) layWingVapour(drawn, at, share, size, left, shot.floorZ);
    drawn.lights.push({ ...tail, color: ramp[4], strength: cruise ? 1.2 : 0.7, reachPx: cell * (cruise ? 3.4 : 2.2) });
  }

  const struck = t - shot.lands;
  if (struck < 0) return;
  layHitFlash(
    drawn,
    shot.to,
    shot.floorZ,
    cell,
    struck,
    0.12,
    (cruise ? 1.6 : swarm ? 1.4 : 2) * power,
    ramp,
    shot.seed + shot.index,
    forward,
    cruise ? 8 : 6
  );
}

/** Draws a missile at a moment, alone or one of a swarm: see the header. */
export const drawMissileShot: ShotLook = (drawn, shot, ramp) => drawMissile(drawn, shot, ramp, false);

/** Draws a cruise missile at a moment: see the header. */
export const drawCruiseShot: ShotLook = (drawn, shot, ramp) => drawMissile(drawn, shot, ramp, true);
