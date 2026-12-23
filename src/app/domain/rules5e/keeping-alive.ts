import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { Use } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { mayAid } from '@axe/domain/rules5e/first-aid';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { doPlain, perform, usesOf } from '@axe/domain/rules5e/uses';

/** How many of its death saves somebody has failed as those with it spend on it what gives it hit points back. */
const AT_DEATHS_DOOR = 2;

/**
 * What one does at once, with nobody left to fight, for a friend beside it that lies dying (see `isDying`), or nothing
 * where there is nothing it can: what keeps that one from dying for sure and costs nothing to do; or a check of
 * medicine; or what heals it, out of the least slot there is, once one more failed death save is the end of it or no
 * check helps.
 */
export function keepAlive(battle: Battle, fighter: Fighter, one: Fighter, draw: Draw): Beat[] | undefined {
  const temper = temperOf(fighter);
  const ways = (['action', 'bonus'] as const)
    .flatMap((as) => usesOf(battle, fighter, as).filter(keepsAlive))
    .map((use) => ({ use, aim: bestAim(battle, fighter, use, temper).aim }))
    .filter(({ aim }) => aim.targets?.includes(one.id));
  const sure = ways.find(({ use }) => use.cast?.spell.kind === 'steady');
  if (sure) return perform(battle, fighter, sure.use, sure.aim, draw);
  const isAided = mayAid(battle, fighter, one);
  if (isAided && (one.failed ?? 0) < AT_DEATHS_DOOR) return doPlain(battle, fighter, 'aid', 'action', draw, one.id);
  const [least] = ways.sort((a, b) => (a.use.cast?.slot ?? 0) - (b.use.cast?.slot ?? 0));
  if (least) return perform(battle, fighter, least.use, least.aim, draw);
  return isAided ? doPlain(battle, fighter, 'aid', 'action', draw, one.id) : undefined;
}

/** Whether what one may do heals somebody, or keeps one that lies dying from it. */
function keepsAlive({ action, cast }: Use): boolean {
  return cast ? cast.spell.kind === 'heal' || cast.spell.kind === 'steady' : action.kind === 'heal';
}
