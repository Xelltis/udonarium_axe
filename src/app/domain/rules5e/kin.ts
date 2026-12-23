import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import type { Creature } from '@axe/domain/rules5e/rules-data';

/** What says of what kinds a creature is: its own, and those it counts as besides (see `Creature.countsAs`). */
export type OfKind = Pick<Creature, 'type' | 'countsAs'>;

/** Whether a creature is of one of some kinds, or counts as one of them. */
export function countsAsOneOf({ type, countsAs }: OfKind, kinds: readonly string[]): boolean {
  return kinds.includes(type) || countsAs?.some((one) => kinds.includes(one)) === true;
}

/** Every kind a creature is of, its own first. */
export function kindsOfCreature({ type, countsAs = [] }: OfKind): CreatureType[] {
  return [type, ...countsAs];
}
