import type { Swing } from '@axe/domain/effect/scene/blade/crescent';
import type { Staged } from '@axe/domain/effect/scene/choreography';
import { glow, type Point, wayBetween } from '@axe/domain/effect/scene/parts';

/*
 * The sword a stroke is made with: solid, its flat side to the plane it sweeps, and taken to light of
 * its colour as it is swung; and the light drawn in to it as it is gathered before a great stroke.
 *
 * A ramp runs from the deepest shadow at 0 to white at 6.
 */

/** How long a sword is against how far its point is held from the hand, its hilt lying behind the hand. */
const SWORD_LONG = 1.18;
const HAND_AT = 0.36;

/** How a sword held is seen: how far it is seen through, how far it is taken to light, and whether it is but an after-image. */
export interface HeldLook {
  readonly alpha: number;
  readonly alight: number;
  readonly ghost?: boolean;
}

/** A sword held in a hand with its point at another, its flat side the way it is given; see the head of this file. */
export function heldSword(drawn: Staged, hand: Point, tip: Point, face: Point, color: string, look: HeldLook): void {
  if (look.alpha <= 0.02) return;
  const { way, length } = wayBetween(hand, tip);
  const size = length * SWORD_LONG;
  const middle = size * (0.5 - HAND_AT) + (length - size * (1 - HAND_AT)) * 0.5;
  drawn.things.push({
    shape: 'sword',
    x: hand.x + way.x * middle,
    y: hand.y + way.y * middle,
    z: hand.z + way.z * middle,
    size,
    way,
    face,
    color,
    alpha: look.alpha,
    alight: look.alight,
    ghost: look.ghost,
  });
}

/** The way the flat side of a sword looks as it sweeps an arc: square to the plane of it, and up rather than down. */
export function sweptFace({ travel, toward }: Pick<Swing, 'travel' | 'toward'>): Point {
  const face = {
    x: travel.y * toward.z - travel.z * toward.y,
    y: travel.z * toward.x - travel.x * toward.z,
    z: travel.x * toward.y - travel.y * toward.x,
  };
  const size = (Math.hypot(face.x, face.y, face.z) || 1) * (face.z < 0 ? -1 : 1);
  return { x: face.x / size, y: face.y / size, z: face.z / size };
}

/** Light drawn in to a blade as it is gathered: sparks closing on a point from all about and above it, faster as it fills. */
export function drawGathering(
  drawn: Staged,
  at: Point,
  cell: number,
  ramp: readonly string[],
  charge: number,
  seed: number,
  forward: number
): void {
  if (charge <= 0 || charge >= 1) return;
  for (let index = 0; index < 10; index++) {
    const turn = (Math.PI * 2 * index) / 10 + (seed % 7);
    const lift = Math.abs(Math.sin(index * 2.4)) * 0.5;
    const cycle = (charge * 3 + index / 10) % 1;
    const out = cell * (1.9 - cycle * 1.7);
    const speed = cell * (2 + 5 * charge);
    drawn.motes.push({
      ...glow(
        { x: at.x + Math.cos(turn) * out, y: at.y + Math.sin(turn) * out, z: at.z + lift * out },
        cell * 0.055,
        ramp[4],
        Math.min(1, cycle * 3) * charge,
        forward
      ),
      shape: 'spark',
      velocity: { x: -Math.cos(turn) * speed, y: -Math.sin(turn) * speed, z: -lift * speed },
      trail: 0.06,
    });
  }
}
