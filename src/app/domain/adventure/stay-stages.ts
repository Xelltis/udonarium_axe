import type { RestedFrom } from '@axe/domain/adventure/rest-stages';
import type { LampId } from '@axe/domain/rules5e/lamps';

/** Where a stay has come to: what is done next in it. */
const STAY_STAGES = ['begins', 'over'] as const;

/**
 * A stay of the party somewhere for some days, away from the place its adventure is in, as far as it has come: it
 * `begins`, all of it paid for, and all but the last night goes by; and it is `over` with that.
 */
export interface StayDeed {
  readonly is: 'stay';
  readonly at: (typeof STAY_STAGES)[number];
  readonly days: number;
  /** How each of them was as it began, by their marks. */
  readonly before?: Readonly<Record<string, RestedFrom>>;
  /** The lights those who held one put out as they left, by their marks, to be lit again as they are back. */
  readonly lit?: Readonly<Record<string, LampId>>;
}

/** Whether something read is a stay that can be gone on with. */
export function isStayDeed({ at, days }: Record<string, unknown>): boolean {
  return (STAY_STAGES as readonly unknown[]).includes(at) && typeof days === 'number' && days > 0;
}
