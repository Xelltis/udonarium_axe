import { type AskAbout, decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isAble } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { truthOf } from '@axe/domain/rules5e/magic-jar';
import { takeSide } from '@axe/domain/rules5e/swaying';

/**
 * Has a creature whose thoughts beasts of some kinds heed command those near enough that fight for somebody else, one
 * after another as it settles on it (see `CreatureTrait.commandsKin`): each does as it would have it for as long as it is
 * that near and the creature lives. No hold is taken of one that does as another has it already, nor of what only has
 * the shape of such a beast.
 */
export function commandKin(battle: Battle, fighter: Fighter): Beat[] {
  if (!isAble(fighter)) return [];
  return (fighter.creature.traits ?? []).flatMap(({ name, commandsKin }) => {
    if (!commandsKin) return [];
    const { ids, feet } = commandsKin;
    const heeds = (one: Fighter): boolean =>
      ids.includes(truthOf(one).id) &&
      !one.dead &&
      !one.gone &&
      one.side !== fighter.side &&
      one.home === undefined &&
      feetBetween(battle.ground.grid, fighter, one) <= feet;
    return battle.fighters.filter(heeds).flatMap((one) => {
      const about: AskAbout = { is: 'commandsKin', who: fighter.id, at: one.id, name };
      if (!decides(battle, fighter, about, { id: name, name }, () => true)) return [];
      one.effects.push({ name, from: fighter.id, sways: true, swaysWithin: feet });
      return [{ is: 'use', who: fighter.id, name, as: 'trait', targets: [one.id] }, ...takeSide(battle, one)];
    });
  });
}
