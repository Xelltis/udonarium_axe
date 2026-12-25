import { clampOr } from '@axe/core/util/clamp';

/** How much weather changes the ground it falls on, where nobody has said, from 0 for not at all to 1. */
export const DEFAULT_WEATHER_GROUND = 0.5;
/** Which way the wind blows where nobody has said: to the right of the table. */
export const DEFAULT_WEATHER_WIND = 90;

/** How much the weather changes the ground, read from what was stored: the usual where that cannot be read. */
export function weatherGroundOf(value: unknown): number {
  return clampOr(isBlank(value) ? null : value, 0, 1, DEFAULT_WEATHER_GROUND);
}

/**
 * Which way the wind blows over the table, in degrees clockwise from its top, read from what was
 * stored: the usual where that cannot be read.
 */
export function weatherWindOf(value: unknown): number {
  const degrees = isBlank(value) ? NaN : Number(value);
  return Number.isFinite(degrees) ? ((degrees % 360) + 360) % 360 : DEFAULT_WEATHER_WIND;
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}
