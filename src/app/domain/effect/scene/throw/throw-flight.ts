import type { EffectThing, EffectThingShape, ThrownPicture } from '@axe/domain/effect/scene/effect-scene';
import { acrossOf, type Point, wayBetween } from '@axe/domain/effect/scene/parts';
import { type FiredShot, levelWay, offsetBy, powerOf } from '@axe/domain/effect/scene/shot/shot-flight';
import type { ThrownDrawing } from '@axe/domain/effect/scene/throw/throw-drawings';
import type { ThrownLook } from '@axe/domain/effect/thrown-looks';

/*
 * Where a weapon thrown is at a moment and how it is turned: along its course, lifted on its arc and
 * swung aside, point first, turning over or spinning flat, so timed that it strikes with the part of it
 * that is made to strike.
 */

/** How a thing is turned: the way its length runs and the way its flat side looks. */
export interface Turned {
  readonly way: Point;
  readonly face: Point;
}

/** A weapon in the hand of one throw: what it is, how large it is drawn and which part of it strikes. */
export interface Thrown {
  readonly shot: FiredShot;
  readonly look: ThrownLook;
  readonly drawing: ThrownDrawing;
  readonly shape: EffectThingShape;
  readonly size: number;
  readonly power: number;
  /** Which side its course swings to: 1 or -1. */
  readonly hand: number;
  /** The way over the floor from the hand to the target, and how far it is. */
  readonly level: Point;
  readonly length: number;
  /** The picture it is, for a board cut to one. */
  readonly picture: ThrownPicture | null;
}

/** How a weapon that turns over is held as it strikes, in radians up from the way it flies. */
const LEADS: Partial<Record<EffectThingShape, number>> = { axe: 1.45, hammer: 1.45, mallet: 1.45, sickle: 1.2 };
/** Where the part that strikes lies on a weapon, along it and across it, as shares of its length. */
const STRIKES_WITH: Partial<Record<EffectThingShape, readonly [number, number]>> = {
  knife: [0.4, 0],
  kunai: [0.38, 0],
  shuriken: [0.36, 0],
  card: [0.36, 0],
  axe: [0.3, 0.27],
  sword: [0.38, 0],
  javelin: [0.44, 0],
  trident: [0.42, 0],
  hammer: [0.32, 0.26],
  sickle: [0.3, 0.3],
  spear: [0.42, 0],
  mallet: [0.3, 0.38],
  picture: [0.4, 0],
};
/** How far the axis of a weapon spinning flat leans off upright, for its flat side to be seen from over the table. */
const FLAT_LEANS = 0.34;
/** Where on its way a grenade meets the floor and hops. */
export const HOPS_AT = 0.7;
const UP: Point = { x: 0, y: 0, z: 1 };

function sum(a: Point, by: number, b: Point, times: number): Point {
  return { x: a.x * by + b.x * times, y: a.y * by + b.y * times, z: a.z * by + b.z * times };
}

/** A way of length one. */
function straight(way: Point): Point {
  const long = Math.hypot(way.x, way.y, way.z) || 1;
  return { x: way.x / long, y: way.y / long, z: way.z / long };
}

function crossed(a: Point, b: Point): Point {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

/** What one shot throws, sized for its grade. */
export function thrownOf(
  shot: FiredShot,
  look: ThrownLook,
  drawing: ThrownDrawing,
  shape: EffectThingShape,
  picture: ThrownPicture | null = null
): Thrown {
  const { length } = wayBetween(shot.from, shot.to);
  const power = powerOf(shot.grade);
  return {
    shot,
    look,
    drawing,
    shape,
    power,
    size: shot.cell * drawing.long * (0.55 + 0.45 * power) * (shot.shots > 1 ? 0.86 : 1),
    hand: (shot.seed + shot.index) % 2 === 0 ? 1 : -1,
    level: levelWay(wayBetween(shot.from, shot.to).way),
    length,
    picture,
  };
}

/** The way across the course over the floor. */
export function asideOf({ level }: Thrown): Point {
  return { x: -level.y, y: level.x, z: 0 };
}

/** Where a weapon is at a share of its flight. */
export function flownTo(thrown: Thrown, along: number): Point {
  const { shot, drawing, length, hand } = thrown;
  const { cell } = shot;
  if (thrown.shape === 'grenade') return hoppedTo(thrown, along);
  const on = shot.pathAt(along);
  const rise = Math.sin(Math.PI * along) * Math.min(length * drawing.arc, cell * drawing.arcMost);
  // The weapons of a volley fan out from the hand to either side and close on the target again.
  const fan = shot.shots > 1 ? ((shot.index % 5) - 2) * 0.05 : 0;
  const swing = Math.sin(Math.PI * along) * length * ((drawing.swings ?? 0) * hand + fan);
  const aside = asideOf(thrown);
  return { x: on.x + aside.x * swing, y: on.y + aside.y * swing, z: on.z + rise };
}

/** Where a grenade is: lobbed to the floor short of the target, and hopping on to its foot. */
function hoppedTo({ shot, drawing, length }: Thrown, along: number): Point {
  const { cell, floorZ } = shot;
  const on = shot.pathAt(along);
  const rests = floorZ + cell * 0.2;
  if (along < HOPS_AT) {
    const share = along / HOPS_AT;
    const rise = Math.sin(Math.PI * share) * Math.min(length * drawing.arc, cell * drawing.arcMost);
    return { x: on.x, y: on.y, z: shot.from.z + (rests - shot.from.z) * share + rise };
  }
  const hop = (along - HOPS_AT) / (1 - HOPS_AT);
  return { x: on.x, y: on.y, z: rests + Math.sin(Math.PI * hop) * cell * 0.75 };
}

/** The share of its flight a weapon is through at a moment, before 0 as it is still held and past 1 once it has struck. */
export function sharesOf({ shot }: Thrown, seconds: number): number {
  return (seconds - shot.launch) / Math.max(shot.lands - shot.launch, 0.02);
}

/** How a weapon is turned at a moment of its flight, or as it goes on turning past it. */
export function turnedAt(thrown: Thrown, seconds: number): Turned {
  const { look, drawing, shot, level, shape, hand } = thrown;
  const round = drawing.rounds * Math.PI * 2;
  const side = asideOf(thrown);
  if (look.flight === 'tumble') {
    const turn = (LEADS[shape] ?? 0) + (shot.lands - seconds) * round;
    return { way: sum(level, Math.cos(turn), UP, Math.sin(turn)), face: { x: -side.x, y: -side.y, z: 0 } };
  }
  if (look.flight === 'flat') {
    const axis = straight(sum(sum(UP, Math.cos(FLAT_LEANS), side, Math.sin(FLAT_LEANS) * hand), 1, level, -0.12));
    const turn = (seconds - shot.lands) * round * hand;
    const across = straight(crossed(axis, level));
    const ahead = crossed(across, axis);
    return { way: sum(ahead, Math.cos(turn), across, Math.sin(turn)), face: axis };
  }
  const share = Math.min(1, Math.max(0, sharesOf(thrown, seconds)));
  const { way } = wayBetween(flownTo(thrown, Math.max(0, share - 0.02)), flownTo(thrown, Math.min(1, share + 0.02)));
  const { lift } = acrossOf(way);
  const roll = (seconds - shot.launch) * round;
  return { way, face: sum(lift, Math.cos(roll), acrossOf(way).side, Math.sin(roll)) };
}

/** Where the part of a weapon that strikes is, for one turned and standing as given. */
export function strikingPart({ shape, size }: Thrown, at: Point, { way, face }: Turned): Point {
  const [along, across] = STRIKES_WITH[shape] ?? [0, 0];
  return offsetBy(offsetBy(at, way, along * size), crossed(way, face), across * size);
}

/** Where a weapon turned as given stands for the part of it that strikes to be at a point. */
export function standingWith(thrown: Thrown, point: Point, turned: Turned): Point {
  const part = strikingPart(thrown, { x: 0, y: 0, z: 0 }, turned);
  return { x: point.x - part.x, y: point.y - part.y, z: point.z - part.z };
}

/** A thing turned about a line by some radians. */
export function turnedBy({ way, face }: Turned, about: Point, turn: number): Turned {
  const spun = (one: Point): Point => {
    const along = one.x * about.x + one.y * about.y + one.z * about.z;
    const across = crossed(about, one);
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    return {
      x: one.x * c + across.x * s + about.x * along * (1 - c),
      y: one.y * c + across.y * s + about.y * along * (1 - c),
      z: one.z * c + across.z * s + about.z * along * (1 - c),
    };
  };
  return { way: spun(way), face: spun(face) };
}

/** The weapon itself, at a point and turned as given. */
export function weaponAt(
  thrown: Thrown,
  at: Point,
  turned: Turned,
  color: string,
  alpha = 1,
  more: Pick<EffectThing, 'alight' | 'ghost'> = {}
): EffectThing {
  const { shape, size, picture } = thrown;
  return { shape, x: at.x, y: at.y, z: at.z, size, ...turned, color, alpha, ...(picture ? { picture } : {}), ...more };
}
