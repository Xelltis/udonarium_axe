import type { BoonGiven, Creature } from '@axe/domain/rules5e/rules-data';

/** What a creature may give whoever rides it for as long as they are on it, by its name (see `CreatureTrait.toRider`). */
export function giftsToRider({ traits = [] }: Pick<Creature, 'traits'>): { name: string; boon: BoonGiven }[] {
  return traits.flatMap(({ name, toRider }) => (toRider ? [{ name, boon: toRider }] : []));
}
