import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { foesOf, isBloodied, isUp } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween } from '@axe/domain/rules5e/battle-ground';
import { isNoLarger } from '@axe/domain/rules5e/fit-for';
import { grant } from '@axe/domain/rules5e/harm';
import type { SmallAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** How many foes beside a friend have one left to itself take that friend off with it. */
const HARD_PRESSED = 2;

/**
 * Has whoever is about to go faster by something that lets it (see `SmallAction.brings`) take a friend beside it along,
 * large at the most, whom it brings with it wherever it goes till its turn ends, at no cost and with nobody striking at
 * that one for it. By itself it takes one that is badly hurt with several foes about it, where a foe stands beside it
 * as well, as it is then about to get away.
 */
export function takeAlong(battle: Battle, fighter: Fighter, { name, brings }: SmallAction, draw: Draw): Beat[] {
  if (!brings) return [];
  const { grid } = battle.ground;
  const beside = battle.fighters.filter(
    (one) =>
      one !== fighter &&
      one.side === fighter.side &&
      isUp(one) &&
      isNoLarger(one, 'large') &&
      feetBetween(grid, fighter, one) <= FEET_A_CELL
  );
  if (beside.length < 1) return [];
  const pressing = (one: Fighter): number =>
    foesOf(battle, fighter).filter((foe) => feetBetween(grid, one, foe) <= FEET_A_CELL).length;
  const options = beside.map(({ id, creature }): AskOption => ({ id, name: creature.name, who: id }));
  const itself = (): string => {
    const [worst] = beside
      .filter((one) => isBloodied(one) && pressing(one) >= HARD_PRESSED)
      .sort((a, b) => a.hp - b.hp);
    return worst && pressing(fighter) > 0 ? worst.id : PASS;
  };
  const pick = decide(battle, fighter, { is: 'gives', who: fighter.id, name }, options, itself);
  const whom = beside.find(({ id }) => id === pick);
  return whom ? grant(battle, whom, { carried: true, until: 'turnEnd' }, { name, by: fighter.id }, draw) : [];
}
