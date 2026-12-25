import type { Staged } from '@axe/domain/effect/scene/choreography';
import type { EffectRibbon } from '@axe/domain/effect/scene/effect-scene';
import { acrossOf, hueOf, type Point } from '@axe/domain/effect/scene/parts';

/*
 * The things that fly, drawn as what they are, whatever look flies them: an arrow, with its wooden
 * shaft, its iron head and its feathers, as long as the cell it is drawn at says; and a missile, solid
 * as the weapons thrown are. Each is laid along the way it flies, nose first.
 */

const SHAFT = '#7a5532';
const HEAD = '#c9ced6';
const HEAD_RIM = '#4a4f57';
const FEATHER = '#f2ece0';

/** A point a way back from a tip along the way it flies, and aside or up from that line. */
function along(tip: Point, way: Point, back: number, aside = 0, side: Point = { x: 0, y: 0, z: 0 }): Point {
  return {
    x: tip.x - way.x * back + side.x * aside,
    y: tip.y - way.y * back + side.y * aside,
    z: tip.z - way.z * back + side.z * aside,
  };
}

/**
 * An arrow flying, its head at `tip` and pointing the way it flies: a streak of light behind it, kept
 * above the floor at `floorZ` as it leaves the bow, the shaft, a head wider than the shaft and drawn to
 * a point, and feathers flaring at the tail.
 */
export function arrowBody(
  tip: Point,
  way: Point,
  cell: number,
  ramp: readonly string[],
  floorZ = Number.NEGATIVE_INFINITY,
  streak = true
): EffectRibbon[] {
  const long = cell * 1.1;
  const ribbons: EffectRibbon[] = [];
  if (streak) {
    const tail = along(tip, way, long * 2.6);
    ribbons.push({
      points: [{ ...tail, z: Math.max(floorZ, tail.z) }, along(tip, way, long * 0.9)],
      widths: [0, cell * 0.14],
      color: hueOf(ramp),
      core: ramp[4],
      alpha: 0.75,
      blend: 'light',
    });
  }
  // The feathers: two vanes flaring out of the shaft at its tail.
  ribbons.push({
    points: [along(tip, way, long), along(tip, way, long * 0.92), along(tip, way, long * 0.72)],
    widths: [cell * 0.2, cell * 0.24, 0],
    color: FEATHER,
    alpha: 1,
    blend: 'color',
  });
  ribbons.push({
    points: [along(tip, way, long * 0.97), along(tip, way, long * 0.78)],
    widths: [cell * 0.05, cell * 0.03],
    color: hueOf(ramp),
    alpha: 1,
    blend: 'color',
  });
  // The shaft, dark-rimmed.
  ribbons.push({
    points: [along(tip, way, long * 0.96), along(tip, way, cell * 0.14)],
    widths: cell * 0.075,
    color: '#3a2716',
    alpha: 1,
    blend: 'color',
  });
  ribbons.push({
    points: [along(tip, way, long * 0.96), along(tip, way, cell * 0.14)],
    widths: cell * 0.045,
    color: SHAFT,
    alpha: 1,
    blend: 'color',
  });
  // The head: wider than the shaft, drawn to its point.
  ribbons.push({
    points: [along(tip, way, cell * 0.24), tip],
    widths: [cell * 0.19, 0],
    color: HEAD_RIM,
    alpha: 1,
    blend: 'color',
  });
  ribbons.push({
    points: [along(tip, way, cell * 0.21), along(tip, way, cell * 0.02)],
    widths: [cell * 0.12, 0],
    color: HEAD,
    alpha: 1,
    blend: 'color',
  });
  return ribbons;
}

/**
 * An arrow stuck where it struck, leaning the way it came: its head buried, the shaft and feathers
 * standing out of the ground.
 */
export function stuckArrow(
  tip: Point,
  way: Point,
  cell: number,
  ramp: readonly string[],
  alpha: number
): EffectRibbon[] {
  return arrowBody(tip, way, cell, ramp, Number.NEGATIVE_INFINITY, false)
    .slice(0, 4)
    .map((ribbon) => ({ ...ribbon, alpha: ribbon.alpha * alpha }));
}

/** The missiles there are: a slim one that flies in swarms, a winged one that hunts, and a great rocket. */
export type MissileShape = 'missile' | 'cruise' | 'rocket';

/**
 * Lays a missile, solid, its nose at `tip` and pointing the way it flies, `long` from nose to motor in
 * table pixels, rolled about its length by `roll` radians from lying level; its nose and its fins are of
 * the colour of the effect.
 */
export function layMissile(
  drawn: Staged,
  shape: MissileShape,
  tip: Point,
  way: Point,
  long: number,
  roll: number,
  ramp: readonly string[]
): void {
  const { side, lift } = acrossOf(way);
  const [c, s] = [Math.cos(roll), Math.sin(roll)];
  drawn.things.push({
    shape,
    ...along(tip, way, long / 2),
    size: long,
    way,
    face: { x: lift.x * c + side.x * s, y: lift.y * c + side.y * s, z: lift.z * c + side.z * s },
    color: hueOf(ramp),
    alpha: 1,
  });
}
