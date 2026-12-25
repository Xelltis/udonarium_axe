import type { ThrownStyle } from '@axe/domain/effect/effect-kind';
import type { EffectPreset } from '@axe/domain/effect/effect-preset';
import type { Staged } from '@axe/domain/effect/scene/choreography';
import type { ThrownPicture } from '@axe/domain/effect/scene/effect-scene';
import { glow, hueOf, type Point, smokePuff, wayBetween } from '@axe/domain/effect/scene/parts';
import { offsetBy, type ShotLook } from '@axe/domain/effect/scene/shot/shot-flight';
import { layVapourRing } from '@axe/domain/effect/scene/shot/shot-parts';
import { layChainOut } from '@axe/domain/effect/scene/throw/throw-chain';
import { THROWN_DRAWINGS } from '@axe/domain/effect/scene/throw/throw-drawings';
import {
  asideOf,
  flownTo,
  HOPS_AT,
  sharesOf,
  strikingPart,
  type Thrown,
  thrownOf,
  turnedAt,
  weaponAt,
} from '@axe/domain/effect/scene/throw/throw-flight';
import { layNet } from '@axe/domain/effect/scene/throw/throw-net';
import { layStrike } from '@axe/domain/effect/scene/throw/throw-strike';
import type { ThrownLook } from '@axe/domain/effect/thrown-looks';

/*
 * A weapon thrown by hand, seen as the solid thing it is from every side. An arm's sweep of light
 * goes over the one who throws it; it flies turning, a swept band of light following the edge of it
 * and its after-images behind it; and it strikes as such a weapon does, and is left standing, falls,
 * comes back or breaks: see throw-strike. One of the middle grade flies in a brighter wake, and one of
 * the highest is alight, its way hung in the air behind it.
 */

/** How long the sweep of the arm is seen, in seconds. */
const SWEEP_S = 0.2;
/** How much of a round the band that follows the edge of a weapon trails behind it, and in how many steps. */
const TRAILS_ROUND = 0.42;
const TRAIL_STEPS = 12;
/** How long the way of a weapon of the highest grade hangs in the air once it has struck, in seconds. */
const HANGS_S = 0.45;

/** The look that draws what a preset throws, behaving as given; a picture not at hand is thrown as a card. */
export function thrownShot(preset: EffectPreset, look: ThrownLook, picture: ThrownPicture | null): ShotLook {
  const style = preset.projectileLook as ThrownStyle;
  const shape = style === 'net' ? 'weight' : style === 'picture' && !picture ? 'card' : style;
  return (drawn, shot, ramp) => {
    if (shot.seconds < shot.launch) return;
    const thrown = thrownOf(shot, look, THROWN_DRAWINGS[style], shape, picture);
    laySweep(drawn, thrown, ramp);
    const share = sharesOf(thrown, shot.seconds);
    if (style === 'net') layNet(drawn, thrown, share, ramp);
    else if (share < 1) layFlying(drawn, thrown, share, ramp);
    if (shot.grade === 3) layWayHung(drawn, thrown, share, ramp);
    if (share >= 1) layStrike(drawn, thrown, ramp);
  };
}

/** The sweep of the arm that throws: a crescent of light over the hand, from behind it to the way thrown. */
function laySweep(drawn: Staged, thrown: Thrown, ramp: readonly string[]): void {
  const { shot, power, level } = thrown;
  const since = shot.seconds - shot.launch;
  if (since < 0 || since >= SWEEP_S) return;
  const share = since / SWEEP_S;
  const reach = shot.cell * (0.62 + 0.18 * power);
  const until = 2.5 - 3 * Math.min(1, share * 1.8);
  const points = Array.from({ length: 10 }, (_unused, at): Point => {
    const turn = until + (1 - at / 9) * 1.5 * (1 - share * 0.4);
    const out = Math.cos(turn) * reach;
    return {
      x: shot.from.x + level.x * out,
      y: shot.from.y + level.y * out,
      z: Math.max(shot.floorZ + 1, shot.from.z + Math.sin(turn) * reach),
    };
  });
  const widths = points.map((_point, at) => shot.cell * 0.26 * power * Math.sin((Math.PI * (at + 0.6)) / 10) ** 0.8);
  const alpha = (1 - share) ** 0.7;
  drawn.ribbons.push(
    { points, widths, color: hueOf(ramp), alpha: 0.75 * alpha, blend: 'color', soft: 0.5 },
    { points, widths: widths.map((wide) => wide * 0.5), color: ramp[4], core: '#ffffff', alpha, blend: 'light' }
  );
}

/** A weapon on its way: its after-images, the band its edge sweeps, and the weapon over them. */
function layFlying(drawn: Staged, thrown: Thrown, share: number, ramp: readonly string[]): void {
  const { shot, look, drawing, size, power, shape } = thrown;
  const { cell, grade, seconds } = shot;
  const flies = shot.lands - shot.launch;
  const at = flownTo(thrown, share);
  const turned = turnedAt(thrown, seconds);
  const hue = hueOf(ramp);
  if (look.ends === 'chained') layChainOut(drawn, thrown, at, turned, share);

  const round = 1 / drawing.rounds;
  const lag = look.flight === 'point' ? 0.028 : round * 0.075;
  for (let ghost = 1; ghost <= 2 + grade; ghost++) {
    const then = seconds - ghost * lag;
    if (then <= shot.launch) break;
    const faint = 0.34 * (1 - ghost / (3 + grade)) * (look.flight === 'point' ? 1.2 : 1);
    drawn.things.push(
      weaponAt(thrown, flownTo(thrown, sharesOf(thrown, then)), turnedAt(thrown, then), ramp[3], faint, { ghost: true })
    );
  }

  if (look.flight === 'point') layPointWake(drawn, thrown, share, ramp);
  else if (look.ends !== 'breaks') layTurningWake(drawn, thrown, flies, ramp);
  drawn.things.push(weaponAt(thrown, at, turned, hue, 1, { alight: grade === 3 ? 0.12 : 0 }));
  if (grade > 1) {
    drawn.motes.push(glow(at, size * (0.9 + 0.25 * power), hue, 0.16 + 0.1 * grade, 0));
    drawn.motes.push(glow(at, cell * 0.5 * power, ramp[4], 0.3 * (grade - 1), cell * 0.3));
  }
  if (shape === 'bomb' || shape === 'grenade') layFuse(drawn, thrown, at, share, ramp);
}

/**
 * What follows a weapon that flies point first, along the way it came: pale lines of speed, and a tail
 * of light for one above the lowest grade, from its butt back so that the weapon is seen before it.
 */
function layPointWake(drawn: Staged, thrown: Thrown, share: number, ramp: readonly string[]): void {
  const { shot, size, power, length } = thrown;
  const { cell, floorZ } = shot;
  const aside = asideOf(thrown);
  const behind = (from: number, long: number, off: number): Point[] =>
    Array.from({ length: 7 }, (_unused, step) => {
      const far = from + long * (1 - step / 6);
      const on = offsetBy(flownTo(thrown, Math.max(0, share - far / length)), aside, off);
      return { ...on, z: Math.max(floorZ + 1, on.z) };
    });
  if (shot.grade > 1) {
    const points = behind(size * 0.42, cell * 2.6 * power, 0);
    const wide = cell * 0.3 * power;
    const swelling = [0, 0.3, 0.6, 0.85, 1, 1, 0.7];
    drawn.ribbons.push(
      {
        points,
        widths: swelling.map((one) => one * wide),
        color: hueOf(ramp),
        alpha: 0.85,
        blend: 'color',
        soft: 0.35,
      },
      {
        points,
        widths: swelling.map((one) => one * wide * 0.5),
        color: ramp[4],
        core: '#ffffff',
        alpha: 1,
        blend: 'light',
      }
    );
  }
  for (const [off, long] of [
    [0.16, 1.7],
    [-0.13, 2.4],
    [0.03, 1.2],
  ]) {
    drawn.ribbons.push({
      points: behind(size * 0.3, cell * long, off * cell),
      widths: [0, 0.2, 0.4, 0.6, 0.8, 0.9, 1].map((one) => one * cell * 0.075),
      color: '#ffffff',
      alpha: 0.8,
      blend: 'color',
      soft: 0.3,
    });
  }
}

/** The band of light swept by the edge of a weapon that turns, and by its other end where that is as sharp. */
function layTurningWake(drawn: Staged, thrown: Thrown, flies: number, ramp: readonly string[]): void {
  const { shot, drawing, size, shape } = thrown;
  const { cell, grade, seconds } = shot;
  const trails = Math.min((TRAILS_ROUND + 0.1 * grade) / drawing.rounds, flies * 0.9);
  const evenly =
    shape === 'shuriken' || shape === 'chakram' || shape === 'shield' || shape === 'boomerang' || shape === 'card';
  const wide = Math.min(size * 0.24, cell * 0.42) * (0.8 + 0.2 * grade);
  for (const end of evenly ? [1, -1] : [1]) {
    const points: Point[] = [];
    for (let step = 0; step <= TRAIL_STEPS; step++) {
      const then = seconds - (trails * (TRAIL_STEPS - step)) / TRAIL_STEPS;
      if (then < shot.launch) continue;
      const turned = turnedAt(thrown, then);
      const at = flownTo(thrown, sharesOf(thrown, then));
      const tip =
        shape === 'axe' || shape === 'hammer' || shape === 'mallet'
          ? strikingPart(thrown, at, turned)
          : offsetBy(at, turned.way, end * size * 0.42);
      points.push({ ...tip, z: Math.max(shot.floorZ + 1, tip.z) });
    }
    if (points.length < 2) continue;
    const shares = points.map((_point, at) => (at + 1) / points.length);
    drawn.ribbons.push(
      {
        points,
        widths: shares.map((s) => wide * s),
        color: hueOf(ramp),
        alpha: 0.62,
        alphas: shares,
        blend: 'color',
        soft: 0.45,
      },
      {
        points,
        widths: shares.map((s) => wide * 0.45 * s),
        color: ramp[4],
        core: '#ffffff',
        alpha: 0.9,
        alphas: shares.map((s) => s * s),
        blend: 'light',
      }
    );
  }
}

/** The spitting fuse of a bomb and the thread of smoke it leaves, or the dust a grenade kicks up as it hops. */
function layFuse(drawn: Staged, thrown: Thrown, at: Point, share: number, ramp: readonly string[]): void {
  const { shot, size, shape } = thrown;
  const { cell, seconds } = shot;
  for (let puff = 1; puff <= 6; puff++) {
    const then = seconds - puff * 0.035;
    if (then <= shot.launch) break;
    const was = flownTo(thrown, sharesOf(thrown, then));
    drawn.motes.push(smokePuff(was, cell * (0.16 + 0.05 * puff), '#8d8a88', 0.5 * (1 - puff / 7), 0));
  }
  if (shape === 'grenade') {
    const since = (share - HOPS_AT) / (1 - HOPS_AT);
    if (since < 0 || since > 0.6) return;
    const hit = flownTo(thrown, HOPS_AT);
    drawn.motes.push(
      smokePuff(
        { ...hit, z: shot.floorZ + cell * 0.1 },
        cell * (0.5 + 1.1 * since),
        '#b9a58c',
        0.7 * (1 - since / 0.6),
        0
      )
    );
    return;
  }
  const { way, face } = turnedAt(thrown, seconds);
  const across = {
    x: way.y * face.z - way.z * face.y,
    y: way.z * face.x - way.x * face.z,
    z: way.x * face.y - way.y * face.x,
  };
  const fuse = offsetBy(offsetBy(at, way, size * 0.5), across, size * 0.11);
  drawn.motes.push(glow(fuse, cell * 0.7, '#ffb347', 0.75, cell * 0.2));
  for (let spark = 0; spark < 5; spark++) {
    drawn.motes.push({
      ...glow(fuse, cell * (0.34 - 0.04 * spark), spark % 2 ? '#fff2b8' : ramp[4], 1, cell * 0.22),
      shape: 'star',
      spin: seconds * 23 + spark * 1.3,
    });
  }
}

/** The way a weapon of the highest grade flew, hung in the air, with a ring of vapour opened where it left the hand. */
function layWayHung(drawn: Staged, thrown: Thrown, share: number, ramp: readonly string[]): void {
  const { shot, power } = thrown;
  const { cell } = shot;
  const since = shot.seconds - shot.launch;
  const fresh = 1 - Math.max(0, shot.seconds - shot.lands) / HANGS_S;
  if (fresh > 0) {
    const steps = 16;
    const until = Math.min(1, share);
    const points = Array.from({ length: steps + 1 }, (_unused, at) => flownTo(thrown, (until * at) / steps));
    const swelling = points.map((_point, at) => Math.sin(Math.PI * Math.min(1, (at + 0.5) / steps) ** 1.6) ** 0.7);
    const wide = cell * 0.2 * power * (0.35 + 0.65 * fresh);
    drawn.ribbons.push(
      {
        points,
        widths: swelling.map((one) => one * wide),
        color: hueOf(ramp),
        alpha: 0.55 * fresh,
        blend: 'color',
        soft: 0.7,
      },
      { points, widths: swelling.map((one) => one * wide * 0.28), color: ramp[4], alpha: 0.9 * fresh, blend: 'light' }
    );
  }
  const open = since / 0.3;
  if (open < 1) {
    const { way } = wayBetween(flownTo(thrown, 0), flownTo(thrown, 0.05));
    const at = offsetBy(shot.from, way, cell * 0.6);
    layVapourRing(
      drawn,
      at,
      way,
      cell * power * (0.25 + 0.6 * open),
      cell * 0.13 * (1 - open * 0.5),
      '#ffffff',
      0.9 * (1 - open),
      shot.floorZ
    );
  }
}
