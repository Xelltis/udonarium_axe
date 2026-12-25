import type { Staged } from '@axe/domain/effect/scene/choreography';
import { acrossOf, lerpPoint, type Point, wayBetween } from '@axe/domain/effect/scene/parts';
import { type FiredShot, offsetBy } from '@axe/domain/effect/scene/shot/shot-flight';
import type { Thrown, Turned } from '@axe/domain/effect/scene/throw/throw-flight';

/** How long a link is, in cells, how much of it shows past the next, and how many links there are at the most. */
const LINK = 0.3;
const SHOWS = 0.66;
const MOST_LINKS = 80;

/** Lays a chain along points, its links turned a quarter from one to the next. */
export function layChain(
  drawn: Staged,
  points: readonly Point[],
  shot: Pick<FiredShot, 'cell' | 'floorZ'>,
  alpha: number
): void {
  if (alpha <= 0.01) return;
  const long = points.slice(1).reduce((sum, point, at) => sum + wayBetween(points[at], point).length, 0);
  const step = Math.max(shot.cell * LINK * SHOWS, long / MOST_LINKS);
  let left = step / 2;
  let nth = 0;
  for (let at = 0; at < points.length - 1; at++) {
    const { way, length } = wayBetween(points[at], points[at + 1]);
    const { side, lift } = acrossOf(way);
    for (; left < length; left += step, nth++) {
      const on = offsetBy(points[at], way, left);
      drawn.things.push({
        shape: 'link',
        ...on,
        z: Math.max(shot.floorZ + shot.cell * 0.05, on.z),
        size: step / SHOWS,
        way,
        face: nth % 2 ? side : lift,
        color: '#ffffff',
        alpha,
      });
    }
    left -= length;
  }
}

/** The points of a chain from the hand to a weapon's butt: slack and swaying by as much as given, in cells. */
export function chainPoints(from: Point, to: Point, shot: FiredShot, slack: number): Point[] {
  const { way } = wayBetween(from, to);
  const { side } = acrossOf(way);
  const steps = 18;
  return Array.from({ length: steps + 1 }, (_unused, at): Point => {
    const share = at / steps;
    const loose = Math.sin(Math.PI * share) * slack * shot.cell;
    const sways = Math.sin(share * 11 - shot.seconds * 26) * loose * 0.5;
    const on = lerpPoint(from, to, share);
    return { x: on.x + side.x * sways, y: on.y + side.y * sways, z: on.z - loose * 0.7 };
  });
}

/** The end of a weapon its chain is made fast to. */
export function buttOf({ size }: Pick<Thrown, 'size'>, at: Point, { way }: Pick<Turned, 'way'>): Point {
  return offsetBy(at, way, -size * 0.44);
}

/** The chain paid out behind a weapon on its way, drawn tighter the nearer it comes to its target. */
export function layChainOut(drawn: Staged, thrown: Thrown, at: Point, turned: Turned, share: number): void {
  const { shot } = thrown;
  layChain(drawn, chainPoints(shot.from, buttOf(thrown, at, turned), shot, 0.75 * (1 - share * 0.85)), shot, 1);
}
