import type { Staged } from '@axe/domain/effect/scene/choreography';
import { glow, type Point } from '@axe/domain/effect/scene/parts';

/**
 * Light drawn in to where a great stroke starts as it is gathered: sparks closing on a point from all about
 * and above it, faster as it fills. A ramp runs from the deepest shadow at 0 to white at 6.
 */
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
