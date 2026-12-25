import { outCubic, type Staged, within } from '@axe/domain/effect/scene/choreography';
import { mixColor } from '@axe/domain/effect/scene/effect-ramp';
import { acrossOf, hueOf, lerpPoint, type Point, wayBetween } from '@axe/domain/effect/scene/parts';
import { leftAt, offsetBy } from '@axe/domain/effect/scene/shot/shot-flight';
import { flownTo, type Thrown } from '@axe/domain/effect/scene/throw/throw-flight';

/** How many rounds of cord the net has, how many cords run out to its hem, and how many points round each. */
const ROUNDS = 5;
const SPOKES = 14;
/** How long it takes to come down over what it is thrown at, in seconds. */
const DROPS_S = 0.2;
const CORD = '#efe3c3';

/**
 * A net, thrown gathered, opening as it flies with the lead at its hem flung wide, and come down over
 * its target, drawn in about its foot, where it lies until the look clears, jerking for a while.
 */
export function layNet(drawn: Staged, thrown: Thrown, share: number, ramp: readonly string[]): void {
  const { shot, size, power } = thrown;
  const { cell, seconds } = shot;
  const left = leftAt(shot);
  if (left <= 0.01) return;
  const open = outCubic(within(share, 0.05, 0.85));
  const fell = outCubic(within(seconds, shot.lands, shot.lands + DROPS_S));
  const along = Math.min(1, share);
  const middle = flownTo(thrown, along);
  const { way } = wayBetween(flownTo(thrown, Math.max(0, along - 0.03)), flownTo(thrown, Math.min(1, along + 0.03)));
  const { side, lift } = acrossOf(way);
  const spin = seconds * 5;
  const wide = size * 0.5 * (0.16 + 0.84 * open);
  const struggles = Math.max(0, 1 - (seconds - shot.lands) / 1.1);
  const foot = { x: shot.aim.x, y: shot.aim.y, z: shot.floorZ };
  const tall = Math.max(cell * 0.9, (shot.aim.z - shot.floorZ) * 1.9);

  const knot = (out: number, turn: number): Point => {
    const round = turn + spin * (1 - fell);
    const flat = offsetBy(
      offsetBy(offsetBy(middle, side, Math.cos(round) * wide * out), lift, Math.sin(round) * wide * out),
      way,
      -cell * 0.9 * out * out * open
    );
    const flying = { ...flat, z: Math.max(shot.floorZ + 1, flat.z) };
    if (fell <= 0) return flying;
    const jerk = Math.sin(seconds * 31 + turn * 3 + out * 5) * cell * 0.07 * struggles * out * (1 - out * 0.6);
    const drawnIn = cell * power * (0.1 + 0.72 * out ** 0.75) + jerk;
    const folds = 1 + 0.09 * Math.sin(turn * 5) * out;
    const lies = {
      x: foot.x + Math.cos(turn) * drawnIn * folds,
      y: foot.y + Math.sin(turn) * drawnIn * folds,
      z: foot.z + tall * (1 - out ** 2.4) + cell * 0.05,
    };
    return lerpPoint(flying, lies, fell);
  };

  const color = mixColor(CORD, hueOf(ramp), 0.25);
  const cord = (points: Point[], thick: number): void => {
    drawn.ribbons.push(
      { points, widths: cell * thick * 2, color: '#2a1c10', alpha: 0.75 * left, blend: 'color' },
      { points, widths: cell * thick, color, alpha: left, blend: 'color' }
    );
  };
  for (let ring = 1; ring <= ROUNDS; ring++) {
    const out = ring / ROUNDS;
    cord(
      Array.from({ length: SPOKES + 1 }, (_unused, at) => knot(out, (at / SPOKES) * Math.PI * 2)),
      ring === ROUNDS ? 0.05 : 0.032
    );
  }
  for (let spoke = 0; spoke < SPOKES; spoke++) {
    const turn = (spoke / SPOKES) * Math.PI * 2;
    cord(
      Array.from({ length: ROUNDS + 1 }, (_unused, at) => knot(at / ROUNDS, turn)),
      0.03
    );
    const hem = knot(1, turn);
    drawn.things.push({
      shape: 'weight',
      ...hem,
      size: cell * 0.2,
      way: { x: 0, y: 0, z: 1 },
      face: { x: 1, y: 0, z: 0 },
      color: hueOf(ramp),
      alpha: left,
    });
  }
}
