import type { Slow } from '@axe/core/util/slices';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canAct, foesOf } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { halfSpeedOf, isStopped, speedOf } from '@axe/domain/rules5e/conditions';
import { asTurnOf, mountLedBy } from '@axe/domain/rules5e/mounted';
import {
  cellsToGetOff,
  getOff,
  getOn,
  isRideFor,
  mayGetOn,
  mayLeadNow,
  mountsBeside,
  turnReins,
} from '@axe/domain/rules5e/riding';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { doPlain } from '@axe/domain/rules5e/uses';

/** What somebody left to itself has worked out of its turn, for it to ride by. */
export interface RidingAbout {
  /** The cell it would do something with its action from, had it so many feet to go, or nothing where it can do nothing. */
  readonly standWith: () => Slow<number | undefined>;
  /** The feet it still goes this turn, and what it draws upon itself on its way to a cell. */
  readonly feet: number;
  readonly dreadTo: (cell: number) => number;
  /** Whether there is a way to anybody it goes at. */
  readonly hasWay: () => boolean;
  /** Goes to the nearest of some cells it can get to, or nowhere where it can get to none. */
  readonly goTo: (isThere: (cell: number) => boolean, feet: number) => Beat[] | null;
}

/**
 * How somebody left to itself rides, before it does anything else in its turn: it gets on a mount it may lead that is
 * faster, where it reaches nobody by itself; takes the lead of one it may; has the one it leads disengage where the way
 * draws a blow, and dash where that alone brings anybody in reach; and gets off one that takes it nowhere.
 */
export function* rideByItself(battle: Battle, rider: Fighter, about: RidingAbout, draw: Draw): Slow<Beat[] | null> {
  if (rider.spent.action) return null;
  if (!rider.riding) return yield* mountUp(battle, rider, about, draw);
  const reins = rider.riding.leads ? [] : turnReins(battle, rider, draw);
  if (reins.length > 0) return reins;
  const mount = mountLedBy(battle, rider);
  const stand = yield* about.standWith();
  if (stand === undefined && !about.hasWay()) return null;
  if (!mount || isStopped(battle, mount) || speedOf(battle, mount) <= 0)
    return stand === undefined ? getOffNearer(battle, rider) : null;
  if (stand === undefined) return spur(battle, mount, 'dash', draw);
  return about.dreadTo(stand) > 0 ? spur(battle, mount, 'slip', draw) : null;
}

/**
 * What somebody left to itself has the mount it leads do at the end of its turn, where that has done nothing yet: it
 * disengages where it is to go off from beside an enemy, and is on its guard where one may yet come up to it.
 */
export function guardMount(battle: Battle, rider: Fighter, goesOff: boolean, draw: Draw): Beat[] | null {
  const mount = mountLedBy(battle, rider);
  if (!mount) return null;
  const isNear = foesOf(battle, rider).some((foe) => {
    const goes = goesOff ? 0 : speedOf(battle, foe);
    return canAct(foe) && feetBetween(battle.ground.grid, foe, mount) <= goes + NEAR_FEET;
  });
  return isNear ? spur(battle, mount, goesOff ? 'slip' : 'dodge', draw) : null;
}

/** How far a creature strikes without going anywhere, most of the time. */
const NEAR_FEET = 5;

function spur(battle: Battle, mount: Fighter, what: 'dash' | 'slip' | 'dodge', draw: Draw): Beat[] | null {
  const beats = asTurnOf(battle, mount, () => doPlain(battle, mount, what, 'action', draw));
  return beats.length > 0 ? beats : null;
}

/** Has somebody that reaches nobody on its own feet get on a faster mount it may lead, or go up to one. */
function* mountUp(battle: Battle, rider: Fighter, about: RidingAbout, draw: Draw): Slow<Beat[] | null> {
  if (rider.creature.type !== 'humanoid') return null;
  const speed = speedOf(battle, rider);
  const isWorth = (mount: Fighter): boolean =>
    isRideFor(battle, rider, mount) && mayLeadNow(battle, rider, mount) && speedOf(battle, mount) > speed;
  if (!battle.fighters.some(isWorth) || !about.hasWay()) return null;
  if ((yield* about.standWith()) !== undefined) return null;
  const isWorthHere = (): Fighter | undefined =>
    mountsBeside(battle, rider).find((one) => isWorth(one) && mayGetOn(battle, rider, one));
  const beside = isWorthHere();
  if (beside) return getOn(battle, rider, beside, true, draw);
  const left = about.feet - halfSpeedOf(battle, rider);
  return left > 0 ? about.goTo(() => isWorthHere() !== undefined, left) : null;
}

/** Has somebody get down from its mount on the side its enemies are nearest to. */
function getOffNearer(battle: Battle, rider: Fighter): Beat[] | null {
  const { grid } = battle.ground;
  const foes = foesOf(battle, rider);
  const far = (at: number): number =>
    Math.min(...foes.map((foe) => feetBetween(grid, { at, span: 1, up: rider.up, within: rider.within }, foe)));
  const [cell] = cellsToGetOff(battle, rider).sort((a, b) => far(a) - far(b));
  return cell === undefined ? null : getOff(battle, rider, cell);
}
