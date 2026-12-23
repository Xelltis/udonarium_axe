import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { canSee } from '@axe/domain/rules5e/conditions';
import type { Creature } from '@axe/domain/rules5e/rules-data';

/** What marks a beast as larger than any of its sort in the land, in the names of the books. */
const GIANT = 'giant-';
/** The beasts of the older book besides those that nobody has seen by merely living in the land. */
const STRANGE: ReadonlySet<string> = new Set(['axe-beak', 'blood-hawk', 'dire-wolf', 'flying-snake', 'stirge']);

/** The feature that has somebody turn into a beast it has seen. */
const WILD_SHAPE = 'Wild Shape';

/** Whether a beast is one of those anybody has seen: an animal of the land, no giant one and none out of tales. */
export function isOrdinary({ id }: Pick<Creature, 'id'>): boolean {
  return !id.startsWith(GIANT) && !STRANGE.has(id);
}

/**
 * Whether somebody has seen a beast, as a druid of the older rules has to have to take its shape: an ordinary one, or
 * one it has met (see `Fighter.beastsMet`); and any of them where nobody keeps count of those it meets.
 */
export function hasSeenBeast({ meets }: Battle, { beastsMet }: Fighter, beast: Creature): boolean {
  return !meets || isOrdinary(beast) || beastsMet?.includes(beast.id) === true;
}

/** Has everybody in a fight who may turn into a beast it has seen remember those out of the ordinary it sees now. */
export function meetBeasts(battle: Battle): void {
  if (!battle.meets || battle.edition !== '5.1') return;
  for (const one of battle.fighters) {
    if (!(one.unshaped ?? one.creature).traits?.some(({ name }) => name === WILD_SHAPE)) continue;
    const met = new Set(one.beastsMet);
    for (const other of battle.fighters) {
      const { creature } = other;
      if (other === one || (creature.builtAs ?? creature.type) !== 'beast' || isOrdinary(creature)) continue;
      if (canSee(battle, one, other)) met.add(creature.id);
    }
    if (met.size > (one.beastsMet?.length ?? 0)) one.beastsMet = [...met];
  }
}
