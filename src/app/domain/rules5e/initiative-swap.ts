import { type AskOption, decide, decides, PASS } from '@axe/domain/rules5e/asking';
import { type Battle, type Beat, canAct, type Fighter, isUp } from '@axe/domain/rules5e/battle';
import { castsOf } from '@axe/domain/rules5e/blows';
import { traitOf } from '@axe/domain/rules5e/conditions';
import { orderOf, trailCallers } from '@axe/domain/rules5e/initiative';

/** What one of an order is called for as it is asked to change places in it. */
const AGREES = 'Swap Initiative';

/**
 * Those who have just rolled for who acts first and may change places with an ally before anybody acts, by the later
 * rules' Alert, in the order they act in.
 */
export function swappersOf(battle: Pick<Battle, 'fighters'>): string[] {
  return orderOf(battle).flatMap((one) =>
    traitOf(one, 'swapsInitiative') && alliesToSwapWith(battle, one).length > 0 ? [one.id] : []
  );
}

/**
 * Has somebody change places with an ally in the order everybody acts in, where it would and the ally is willing: each
 * then goes by what the other rolled. Neither of them may be unable to act.
 */
export function swapInitiative(battle: Battle, fighter: Fighter): Beat[] {
  const allies = traitOf(fighter, 'swapsInitiative') ? alliesToSwapWith(battle, fighter) : [];
  if (allies.length < 1) return [];
  const about = { is: 'order', who: fighter.id, total: fighter.initiative } as const;
  const offered = allies.map(({ id, initiative }): AskOption => ({ id, name: AGREES, who: id, initiative }));
  const picked = decide(battle, fighter, about, offered, () => pickedByItself(battle, fighter, allies));
  const ally = allies.find(({ id }) => id === picked);
  const agrees = { id: 'swap', name: AGREES };
  if (!ally || !decides(battle, ally, { ...about, at: ally.id }, agrees, () => true)) return [];
  [fighter.initiative, ally.initiative] = [ally.initiative, fighter.initiative];
  trailCallers(battle.fighters);
  return [{ is: 'swap', who: fighter.id, with: ally.id }];
}

/** Those one may change places with, in the order they act in: whoever rolled the same is as well off as it is. */
function alliesToSwapWith(battle: Pick<Battle, 'fighters'>, fighter: Fighter): Fighter[] {
  if (!canAct(fighter)) return [];
  return orderOf(battle).filter(
    (one) => one.side === fighter.side && one.initiative !== fighter.initiative && canAct(one)
  );
}

/** Whom one left to itself has go in its place: the first who casts over an area, before an enemy that would act first. */
function pickedByItself(battle: Battle, fighter: Fighter, allies: readonly Fighter[]): string {
  if (castsWide(battle, fighter)) return PASS;
  const isBeaten = ({ initiative }: Fighter): boolean =>
    battle.fighters.some(
      (foe) =>
        foe.side !== fighter.side && isUp(foe) && foe.initiative <= fighter.initiative && foe.initiative >= initiative
    );
  return (
    allies.find((ally) => ally.initiative < fighter.initiative && castsWide(battle, ally) && isBeaten(ally))?.id ?? PASS
  );
}

/** Whether somebody has a spell ready that takes a slot and has all in an area save against it. */
function castsWide(battle: Battle, fighter: Fighter): boolean {
  return castsOf(battle, fighter, 'action').some(
    ({ cast }) => cast?.slot !== undefined && cast.spell.kind === 'save' && cast.spell.area !== undefined
  );
}
