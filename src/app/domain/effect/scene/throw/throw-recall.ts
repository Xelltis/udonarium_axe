import { outCubic, type Staged, within } from '@axe/domain/effect/scene/choreography';
import { acrossOf, glow, hueOf, lerpPoint, type Point } from '@axe/domain/effect/scene/parts';
import { aboutWay, offsetBy, runOf } from '@axe/domain/effect/scene/shot/shot-flight';
import { layVapourRing } from '@axe/domain/effect/scene/shot/shot-parts';
import {
  asideOf,
  standingWith,
  type Thrown,
  type Turned,
  turnedAt,
  turnedBy,
  weaponAt,
} from '@axe/domain/effect/scene/throw/throw-flight';

/*
 * A weapon called back to the hand. It stands where it struck, or hangs over it where it is heavy and
 * was thrown up by the blow, until light runs in to it and it kindles; then it tears itself loose and
 * flies back the way it came, a spear butt first and a hammer turning over, faster and faster, and is
 * caught in a ring of light and held up for a moment.
 */

/** How long it waits before it is called, how long a call takes to reach it, and how long it is held up once caught, in seconds. */
const WAITS_S = 0.38;
const CALLED_S = 0.2;
const HELD_S = 0.34;
/** How long it takes to come back, at the least and at the most, in seconds. */
const BACK_S: readonly [number, number] = [0.26, 0.46];
/** How far a blade that waits quivers at first, in radians, how fast, and how soon it is still. */
const QUIVER = 0.2;
const QUIVER_RATE = 52;
const QUIVER_DIES = 8;
const UP: Point = { x: 0, y: 0, z: 1 };

/** Lays a weapon that is called back, at a moment from the instant it struck. */
export function layRecalled(drawn: Staged, thrown: Thrown, since: number, ramp: readonly string[]): void {
  const { shot, length } = thrown;
  const back = Math.min(BACK_S[1], Math.max(BACK_S[0], length / (shot.cell * 24)));
  if (since < WAITS_S) layWaiting(drawn, thrown, since, ramp);
  else if (since < WAITS_S + back) layHoming(drawn, thrown, (since - WAITS_S) / back, back, ramp);
  else layCaught(drawn, thrown, since - WAITS_S - back, ramp);
}

/** Whether a weapon is thrown up by its blow and hangs in the air, rather than standing in what it struck. */
function hangs({ look }: Thrown): boolean {
  return look.weight === 2 || look.flight === 'flat';
}

/** Where a weapon waits and how it is turned, a while after it struck. */
function waitingAt(thrown: Thrown, since: number): { readonly at: Point; readonly turned: Turned } {
  const { shot, level } = thrown;
  const landed = turnedAt(thrown, shot.lands);
  if (!hangs(thrown)) {
    const swung = QUIVER * Math.exp(-since * QUIVER_DIES) * Math.sin(since * QUIVER_RATE);
    const turned = turnedBy(landed, asideOf(thrown), swung);
    const buried = offsetBy(shot.to, landed.way, shot.cell * 0.2);
    return { at: standingWith(thrown, buried, turned), turned };
  }
  const risen = outCubic(within(since, 0, WAITS_S));
  const struck = standingWith(thrown, shot.to, landed);
  const at = {
    x: struck.x - level.x * shot.cell * 0.7 * risen,
    y: struck.y - level.y * shot.cell * 0.7 * risen,
    z: struck.z + shot.cell * 1.15 * risen,
  };
  return { at, turned: turnedBy(landed, asideOf(thrown), 1.5 * risen) };
}

/** The weapon waiting, and in the last of it the light that runs in to it. */
function layWaiting(drawn: Staged, thrown: Thrown, since: number, ramp: readonly string[]): void {
  const { shot, power, size } = thrown;
  const { cell } = shot;
  const { at, turned } = waitingAt(thrown, since);
  const called = within(since, WAITS_S - CALLED_S, WAITS_S);
  drawn.things.push(weaponAt(thrown, at, turned, hueOf(ramp), 1, { alight: 0.6 * called * called }));
  if (called <= 0) return;
  drawn.motes.push(glow(at, size * (0.5 + 0.6 * called), hueOf(ramp), 0.5 * called, cell * 0.2));
  const next = runOf(shot, 41);
  for (let mote = 0; mote < 12; mote++) {
    const out = aboutWay(UP, next() * Math.PI * 2);
    const lag = next() * 0.45;
    const rise = (next() - 0.3) * 0.9;
    const closed = within(called, lag, 1);
    if (closed <= 0 || closed >= 1) continue;
    const far = cell * 1.9 * power * (1 - closed);
    const from = { x: at.x + out.x * far, y: at.y + out.y * far, z: Math.max(shot.floorZ + 1, at.z + rise * far) };
    drawn.motes.push({
      ...glow(from, cell * 0.12, closed < 0.6 ? ramp[4] : '#ffffff', 0.4 + 0.6 * closed, cell * 0.3),
      shape: 'spark',
      velocity: { x: -out.x * cell * 9, y: -out.y * cell * 9, z: -rise * cell * 9 },
      trail: 0.05,
    });
  }
}

/** Where a weapon is on its way back and how it is turned, at a share of it. */
function homingAt(thrown: Thrown, share: number): { readonly at: Point; readonly turned: Turned } {
  const { shot, look, level, length } = thrown;
  const { at: from, turned } = waitingAt(thrown, WAITS_S);
  const gone = Math.min(1, Math.max(0, share)) ** 1.55;
  const on = lerpPoint(from, shot.from, gone);
  const at = { ...on, z: on.z + Math.sin(Math.PI * gone) * Math.min(length * 0.1, shot.cell * 1.1) };
  if (look.flight === 'point') {
    // It comes back butt first, its tip still towards what it struck.
    const tips = Math.max(0, 1 - gone * 6);
    const way = { x: level.x, y: level.y, z: turned.way.z * tips - 0.12 * Math.sin(Math.PI * gone) };
    const long = Math.hypot(way.x, way.y, way.z);
    const straight = { x: way.x / long, y: way.y / long, z: way.z / long };
    return { at, turned: turnedBy({ way: straight, face: acrossOf(straight).lift }, straight, gone * 9) };
  }
  // It turns over as it comes, so many times that it comes into the hand upright.
  const lead = Math.atan2(turned.way.z, turned.way.x * level.x + turned.way.y * level.y);
  const upright = Math.PI / 2 - lead + Math.PI * 4;
  if (look.flight === 'flat') return { at, turned: turnedBy(turned, turned.face, gone * Math.PI * 5) };
  return { at, turned: turnedBy(turned, asideOf(thrown), -upright * gone) };
}

/** The weapon flying back: its after-images, a tail of light down the way it comes, and the weapon alight before it. */
function layHoming(drawn: Staged, thrown: Thrown, share: number, back: number, ramp: readonly string[]): void {
  const { shot, size, power } = thrown;
  const { cell } = shot;
  const hue = hueOf(ramp);
  const { at, turned } = homingAt(thrown, share);
  for (let ghost = 1; ghost <= 4; ghost++) {
    const then = share - (ghost * 0.02) / back;
    if (then <= 0) break;
    const was = homingAt(thrown, then);
    drawn.things.push(weaponAt(thrown, was.at, was.turned, ramp[3], 0.34 * (1 - ghost / 5), { ghost: true }));
  }
  const points = Array.from(
    { length: 10 },
    (_unused, step) => homingAt(thrown, Math.max(0, share - 0.5 * (1 - step / 9))).at
  );
  const swelling = points.map((_point, step) => (step / 9) ** 0.8);
  const wide = cell * 0.46 * power;
  drawn.ribbons.push(
    { points, widths: swelling.map((one) => one * wide), color: hue, alpha: 0.8, blend: 'color', soft: 0.45 },
    {
      points,
      widths: swelling.map((one) => one * wide * 0.5),
      color: ramp[4],
      core: '#ffffff',
      alpha: 1,
      blend: 'light',
    }
  );
  if (share < 0.45) {
    const torn = homingAt(thrown, 0).at;
    const open = share / 0.45;
    const way = { x: -thrown.level.x, y: -thrown.level.y, z: 0 };
    layVapourRing(
      drawn,
      torn,
      way,
      cell * power * (0.3 + 0.9 * open),
      cell * 0.14 * (1 - open),
      '#ffffff',
      0.9 * (1 - open),
      shot.floorZ
    );
  }
  drawn.motes.push(glow(at, size * 0.9, hue, 0.5, 0), glow(at, cell * 0.7 * power, ramp[4], 0.6, cell * 0.3));
  drawn.things.push(weaponAt(thrown, at, turned, hue, 1, { alight: 0.45 }));
}

/** The weapon caught: a star and a ring of light at the hand, and it held up there as the light goes out of it. */
function layCaught(drawn: Staged, thrown: Thrown, since: number, ramp: readonly string[]): void {
  const { shot, look, power, size } = thrown;
  if (since >= HELD_S) return;
  const { cell, from } = shot;
  const share = since / HELD_S;
  const left = 1 - share;
  const lifted = outCubic(within(since, 0, 0.12));
  const last = homingAt(thrown, 1);
  const turned = look.flight === 'point' ? turnedBy(last.turned, asideOf(thrown), -1.35 * lifted) : last.turned;
  const at = { ...from, z: from.z + size * (look.flight === 'point' ? 0.12 : 0.3) * lifted };
  drawn.things.push(weaponAt(thrown, at, turned, hueOf(ramp), Math.min(1, left * 2.4), { alight: 0.5 * left * left }));
  drawn.motes.push(glow(from, cell * 1.6 * power, hueOf(ramp), 0.6 * left, cell * 0.2));
  for (const [spin, trail] of [
    [0, 6],
    [Math.PI / 2, 3.4],
  ]) {
    drawn.motes.push({ ...glow(from, cell * 0.36 * left, '#ffffff', left, cell * 0.5), shape: 'flare', trail, spin });
  }
  layVapourRing(
    drawn,
    from,
    thrown.level,
    cell * power * (0.3 + 0.9 * outCubic(share)),
    cell * 0.16 * left,
    ramp[4],
    left,
    shot.floorZ
  );
  drawn.lights.push({ ...from, color: ramp[4], strength: 0.9 * left, reachPx: cell * 2.4 });
}
