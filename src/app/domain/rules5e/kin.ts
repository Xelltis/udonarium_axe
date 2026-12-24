import type { EffectOn } from '@axe/domain/rules5e/battle';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import type { Creature } from '@axe/domain/rules5e/rules-data';

/** What says of what kinds a creature is: its own, and those it counts as besides (see `Creature.countsAs`). */
export type OfKind = Pick<Creature, 'type' | 'countsAs' | 'seems'>;

/** Whether a creature is of one of some kinds, or counts as one of them. */
export function countsAsOneOf({ type, countsAs, seems }: OfKind, kinds: readonly string[]): boolean {
  if (seems) return kinds.includes(seems);
  return kinds.includes(type) || countsAs?.some((one) => kinds.includes(one)) === true;
}

/** Every kind a creature is of, its own first. */
export function kindsOfCreature({ type, countsAs = [], seems }: OfKind): CreatureType[] {
  return seems ? [seems] : [type, ...countsAs];
}

/**
 * A creature as magic takes it to be of another kind than its own by what lies on it, or no more once nothing does (see
 * `BoonGiven.seems`).
 */
export function withSeeming(creature: Creature, effects: readonly Pick<EffectOn, 'boon'>[] = []): Creature {
  const seems = effects.find(({ boon }) => boon?.seems)?.boon?.seems;
  return creature.seems === seems ? creature : { ...creature, seems };
}
