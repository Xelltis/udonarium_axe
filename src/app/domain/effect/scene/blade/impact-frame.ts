import type { Impact } from '@axe/domain/effect/scene/blade/cut-impact';
import { type Staged, within } from '@axe/domain/effect/scene/choreography';
import { floorMark, starBurst } from '@axe/domain/effect/scene/parts';

/*
 * The impact frame of a cut struck hard: for the instant it crosses, the floor under it flashes white
 * and rays of light burst out of where it crossed, which stand a moment longer.
 */

/** How long the floor is lit, and how long the rays last, in seconds. */
const FLASH_S = 0.07;
const RAYS_S = 0.22;

/**
 * The impact frame of a cut, as large as `size` in table pixels, `since` seconds after it crosses; see
 * the head of this file.
 */
export function drawImpactFrame(drawn: Staged, impact: Impact, size: number, since: number): void {
  if (since < 0 || since >= RAYS_S) return;
  const { at, tones, forward, seed } = impact;
  const lit = 1 - within(since, 0, FLASH_S);
  if (impact.floor && lit > 0) {
    drawn.floor.push(floorMark('disc', impact.floor, size * 1.5, 1, '#ffffff', 0.5 * lit, 'light', 0));
  }
  drawn.motes.push(...starBurst(at, size * 2.3, tones.glow, since / RAYS_S, forward + 5, 8, seed));
}
