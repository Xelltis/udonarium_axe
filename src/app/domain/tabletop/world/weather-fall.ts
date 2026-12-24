import { clamp } from '@axe/core/util/clamp';
import { seededRandom } from '@axe/core/util/seeded-random';

/** The most of one kind of thing in the air the scene draws at once, however wide the camera takes in. */
export const MAX_WEATHER_FALL = 6000;

/**
 * How many of what falls this thick, to a square a thousand table pixels across, fall within a square of
 * the board this many across, held to what the scene draws at once.
 */
export function weatherFallCount(perMegapixel: number, acrossPx: number): number {
  if (!(acrossPx > 0) || !(perMegapixel > 0)) return 0;
  return Math.min(MAX_WEATHER_FALL, Math.round((perMegapixel * acrossPx * acrossPx) / 1_000_000));
}

/**
 * How wide a square of the board the drops are kept falling over, to take in this many table pixels:
 * in steps that double, so that the drops do not move as the camera draws in and out, but only where
 * it crosses a step.
 */
export function weatherFallSquarePx(acrossPx: number): number {
  const wanted = clamp(acrossPx, 256, 8192);
  return 2 ** Math.ceil(Math.log2(wanted));
}

/**
 * How wide a square round where the camera looks the drops are kept falling over, for a camera
 * standing this far off it: about as wide as it takes in.
 */
export function weatherFallSpanPx(distancePx: number): number {
  return weatherFallSquarePx(distancePx * 1.6);
}

/**
 * Where each drop starts within the square it falls over, as shares of it across, up and down, and a
 * fourth number of its own that sets how opaque, how large and how far through its sway it is. The
 * same on every screen, so the same drops fall everywhere.
 */
export function weatherFallSeeds(count: number): Float32Array {
  const random = seededRandom(9137);
  const seeds = new Float32Array(Math.max(0, count) * 4);
  for (let index = 0; index < seeds.length; index++) seeds[index] = random();
  return seeds;
}
