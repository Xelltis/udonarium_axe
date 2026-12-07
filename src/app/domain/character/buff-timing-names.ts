/**
 * When a buff's remaining rounds are counted down.
 *
 * `none` is never: a state that holds until somebody takes it away, which is what a status
 * ailment with no duration is. Nothing counts it down, by the clock or by hand.
 *
 * Kept apart from what reads a buff's elements, so that what only reads the room's list of states,
 * as a recording drawn away from the page does, loads nothing of the synchronised objects.
 */
export const BUFF_TIMINGS = ['roundEnd', 'turnStart', 'turnEnd', 'none'] as const;

export type BuffTiming = (typeof BUFF_TIMINGS)[number];

export const DEFAULT_BUFF_TIMING: BuffTiming = 'roundEnd';
