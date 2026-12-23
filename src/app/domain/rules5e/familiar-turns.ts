import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canAct, foesOf } from '@axe/domain/rules5e/battle';
import { feetBetween, hasLine, wayTo } from '@axe/domain/rules5e/battle-ground';
import { canSee, slipsBy } from '@axe/domain/rules5e/conditions';
import { familiarOf } from '@axe/domain/rules5e/familiars';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { doPlain } from '@axe/domain/rules5e/uses';
import { reachOfOwn, walk } from '@axe/domain/rules5e/walking';

/** How near an enemy is to be for somebody to help another strike it, in feet. */
const HELP_WITHIN = 5;
/** How many feet out of its way a familiar goes to keep from drawing one blow, which is as good as its death. */
const DREAD = 60;
/** What a friend beside an enemy counts for against one that only has it in sight, as it is to be helped against that. */
const BESIDE = 3;

/** How a familiar helps: the enemy it does so against, and the cell it does so from. */
interface Helping {
  foe: Fighter;
  cell: number;
}

/**
 * Has a familiar help a friend strike an enemy: it goes beside that first, where it gets there with so many feet and is
 * likely to get off again. None where nobody is to be helped.
 */
export function helpAFriend(battle: Battle, familiar: Fighter, feet: number, draw: Draw): Beat[] | null {
  const reach = reachOfOwn(battle, familiar, feet, DREAD);
  const best = bestToHelp(battle, familiar, (cell) => (cell === familiar.at ? 0 : reach.feet[cell]), reach.stops);
  if (!best) return null;
  if (best.cell === familiar.at) return doPlain(battle, familiar, 'help', 'action', draw, best.foe.id);
  familiar.spent.walks++;
  const beats = walk(battle, familiar, wayTo(reach, best.cell), feet, draw);
  return beats.length > 0 ? beats : null;
}

function bestToHelp(
  battle: Battle,
  familiar: Fighter,
  feetTo: (cell: number) => number,
  stops: (cell: number) => boolean
): Helping | undefined {
  const { ground } = battle;
  const foes = foesOf(battle, familiar)
    .filter((foe) => canSee(battle, familiar, foe) && !isHelpedAgainst(foe))
    .map((foe) => ({ foe, abetted: abettingAgainst(battle, familiar, foe) }))
    .filter(({ abetted }) => abetted > 0)
    .sort((a, b) => b.abetted - a.abetted || a.foe.hp - b.foe.hp);
  for (const { foe, abetted } of foes) {
    if (!isBold(battle, familiar, abetted)) continue;
    const beside = [...ground.cells.keys()]
      .filter((cell) => Number.isFinite(feetTo(cell)) && (cell === familiar.at || stops(cell)))
      .filter((cell) => {
        const spot = { at: cell, span: familiar.span };
        return feetBetween(ground.grid, spot, foe) <= HELP_WITHIN && hasLine(ground, spot, foe);
      })
      .sort((a, b) => feetTo(a) - feetTo(b));
    if (beside.length > 0) return { foe, cell: beside[0] };
  }
  return undefined;
}

/** Whether a blow at somebody is made the easier by the help of another already. */
function isHelpedAgainst({ effects }: Fighter): boolean {
  return effects.some(({ name, boon }) => name === 'Help' && boon?.easyToHit === true);
}

/** How many friends of a familiar may strike an enemy before its next turn, those beside that counting for more. */
function abettingAgainst({ fighters, ground }: Battle, familiar: Fighter, foe: Fighter): number {
  return fighters
    .filter((one) => one !== familiar && one.side === familiar.side && !one.familiar && !one.idle && canAct(one))
    .map((one) => (feetBetween(ground.grid, one, foe) <= HELP_WITHIN ? BESIDE : hasLine(ground, one, foe) ? 1 : 0))
    .reduce<number>((sum, one) => sum + one, 0);
}

/**
 * Whether a familiar goes beside an enemy so many may strike: one that flies by does at any time, and any other unhurt
 * and where a friend beside that enemy keeps it busy.
 */
function isBold(battle: Battle, familiar: Fighter, abetted: number): boolean {
  if (slipsBy(familiar)) return true;
  return familiar.hp >= familiar.maxHp && abetted >= BESIDE;
}

/**
 * Whether a familiar stays where there are enemies as its turn ends, for whoever called it to have it attack them: as
 * long as it has more than half of its hit points left. Any other keeps away from them.
 */
export function staysToAttack(battle: Battle, familiar: Fighter): boolean {
  const caller = battle.fighters.find(({ id }) => id === familiar.calledBy);
  if (!caller || familiarOf(battle, caller) !== familiar) return false;
  const bids = caller.creature.traits?.some(({ does }) => does === 'bidsFamiliar' || does === 'bidsQuickly') === true;
  return bids && familiar.hp * 2 > familiar.maxHp;
}
