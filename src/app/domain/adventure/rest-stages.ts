import { recordOf } from '@axe/domain/adventure/run-text';
import type { LampId } from '@axe/domain/rules5e/lamps';

/** A rest the books know: an hour of it, or a night. */
export type RestKind = 'shortRest' | 'longRest';

/** How somebody was as a rest began: its hit points, and the hit dice it had left. */
export interface RestedFrom {
  readonly hp: number;
  readonly dice: number;
}

/** A band that comes upon the party in some hour of a long rest. */
export interface RestComer {
  readonly band: string;
  readonly hour: number;
  /** How many seconds of the rest are over as it does. */
  readonly slept: number;
  /** The spell of the shelter that keeps it out for a while, or all through the rest where that is `safe`. */
  readonly spell?: string;
}

/** Where a rest has come to: what is done next in it. */
const REST_STAGES = ['begins', 'hour', 'lies', 'comesUpon', 'wakes'] as const;

/**
 * A rest of the party as far as it has come, which goes on from one thing somebody settles on to the next: it `begins`;
 * an `hour` of it is over, as of a short one, or of the wait before a long one may begin; they all lie down for the
 * night (`lies`); a band `comesUpon` them; or the night is over (`wakes`).
 */
export interface RestDeed {
  readonly is: 'rest';
  readonly kind: RestKind;
  readonly at: (typeof REST_STAGES)[number];
  /** How each of them was as it began, by their marks. */
  readonly before?: Readonly<Record<string, RestedFrom>>;
  /** What is to be told of it once it is over, line by line. */
  readonly told?: readonly string[];
  /** The hours yet to wait before a long rest may begin. */
  readonly waits?: number;
  /** Those who roll no more hit dice while they wait, by their marks. */
  readonly sated?: readonly string[];
  /** When the party lay down, in the seconds of the story. */
  readonly from?: number;
  /** The hit points those had who lay down, by their marks, as they did so or as the last hour more of it began. */
  readonly lay?: Readonly<Record<string, number>>;
  /** Whether nothing gets at them all through the night. */
  readonly safe?: boolean;
  /** How many hours longer it has become. */
  readonly longer?: number;
  readonly comer?: RestComer;
  /** The lights those who held one put out as they lay down, by their marks, to be lit again as they wake. */
  readonly lit?: Readonly<Record<string, LampId>>;
}

/** Whether something read is a rest that can be gone on with. */
export function isRestDeed(read: Record<string, unknown>): boolean {
  const { kind, at, comer } = read;
  if (kind !== 'shortRest' && kind !== 'longRest') return false;
  if (!(REST_STAGES as readonly unknown[]).includes(at)) return false;
  return at !== 'comesUpon' || typeof recordOf(comer)['band'] === 'string';
}
