import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import type { SmallAction } from '@axe/domain/rules5e/rules-data';

/** The spell that hallows a place. */
const HALLOW = 'hallow';

/**
 * Has somebody know of how much is hallowed, or the other way about, so near them as what they do has them feel for
 * creatures of some kinds: things on the floor, and places a spell has made so. Nobody is told where there is nothing.
 */
export function feelHallowed(battle: Battle, fighter: Fighter, { name, gives }: SmallAction): Beat[] {
  const feet = gives?.knows?.feet ?? 0;
  const { grid } = battle.ground;
  const isNear = (cells: readonly number[]): boolean =>
    cells.some((at) => feetBetween(grid, fighter, { at, span: 1 }) <= feet);
  const things = (battle.floor?.things() ?? []).filter(({ hallowed, cells }) => hallowed && isNear(cells));
  const places = battle.standing.filter(
    ({ spell, cells, centre }) => spell === HALLOW && isNear(cells ?? (centre === undefined ? [] : [centre]))
  );
  const many = things.length + places.length;
  return many > 0 ? [{ is: 'works', who: fighter.id, name, wrought: { is: 'holy', many } }] : [];
}
