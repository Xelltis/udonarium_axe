import { chanceOfCheck, type CheckAsked, rollCheck } from '@axe/domain/rules5e/ability-checks';
import { type Battle, type Beat, type Fighter, homeOf, mayTouch } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, hasLine } from '@axe/domain/rules5e/battle-ground';
import { canSeeAt } from '@axe/domain/rules5e/conditions';
import type { GearId } from '@axe/domain/rules5e/gear-goods';
import { firstLeft, goodsLeft, hasGoodsAtHand, takeGoods } from '@axe/domain/rules5e/gear-held';
import { hasHands } from '@axe/domain/rules5e/grappling';
import { cellsOfStone, slowStone } from '@axe/domain/rules5e/rolling-stones';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import {
  isRolling,
  type SnareNeed,
  type SnareStop,
  type SnareStopId,
  STONE_DC,
  stopsOf,
} from '@axe/domain/rules5e/snare-rules';
import {
  calledSnare,
  foundOf,
  isSet,
  pathOfDarts,
  pitUnder,
  shutLid,
  type Snare,
  spring,
} from '@axe/domain/rules5e/snares';
import { checkWithTools, hasToolsAtHand } from '@axe/domain/rules5e/thieves-tools';

/** Holding back a stone that rolls, whoever knows how it came to. */
const SLOWED: SnareStop = { id: 'hold-back', after: [], check: 'might', dc: STONE_DC, where: 'stone' };

/** What gets a lid open that a spring shut over somebody: strength, from either side, or its spring taken apart from within. */
const FORCED_OPEN: readonly SnareStop[] = [
  { id: 'pry', after: [], check: 'might', dc: 20 },
  { id: 'unspring', after: [], check: 'tools', dc: 15, needs: 'tools', where: 'within' },
];

/** What is wedged under a plate or into the edge of a lid: a spike, which stays there, or something like one. */
const SPIKES = ['iron-spikes', 'piton'] as const satisfies readonly GearId[];
const LIKE_SPIKES = ['crowbar', 'small-knife'] as const satisfies readonly GearId[];

/** How far over them somebody down in a pit gets at the lid of it, in feet. */
const REACHED_UP_FEET = 10;

/** How far off a pole touches something, in feet. */
const POLE_FEET = 10;

/** Whether a way of stopping a trap takes hands, as all do but one by strength alone and one that sets it off. */
function takesHands({ check, springs }: SnareStop): boolean {
  return check !== 'might' && !springs;
}

/** Whether somebody could go about a way of stopping a trap, with the limbs and what else it takes to hand. */
export function couldStop(battle: Battle, who: Fighter, stop: SnareStop): boolean {
  if (takesHands(stop) && !hasHands(battle, who)) return false;
  return stop.needs === undefined || hasToStop(battle, who, stop.needs);
}

/**
 * Whether somebody has to hand what a way of stopping a trap needs: thieves’ tools; something with an edge, a weapon
 * or those; a spike, or something like one, as a weapon that cuts or pierces is; or something to stuff a hole with, for
 * which whatever anybody wears does. Where nothing is told of what the party has, there is a spike about.
 */
export function hasToStop(battle: Battle, who: Fighter, need: SnareNeed): boolean {
  const hasAnyOf = (ids: readonly GearId[]): boolean => firstLeft(battle, ids) !== undefined;
  switch (need) {
    case 'tools':
      return hasToolsAtHand(battle, who);
    case 'edge':
      return hasToolsAtHand(battle, who) || hasEdge(who) || hasAnyOf(['small-knife']);
    case 'spike':
      return battle.goods === undefined || hasEdge(who) || hasAnyOf([...SPIKES, ...LIKE_SPIKES]);
    case 'stuffing':
      return true;
  }
}

/** Whether somebody holds a weapon that cuts or pierces. */
function hasEdge({ creature: { actions = [] } }: Fighter): boolean {
  return actions.some(
    (one) =>
      one.kind === 'attack' &&
      (one.arm !== undefined || one.plus !== undefined || one.weapon === true) &&
      (one.hit?.damage ?? []).some(({ type }) => type === 'slashing' || type === 'piercing')
  );
}

/**
 * What one of the party may do about a trap from where it stands, by what was found of that and what it has to hand:
 * the ways the books tell of (see `stopsOf`), setting it off on purpose among them, and, once it has gone off, holding
 * back the stone it let go and getting a lid open that shut again.
 */
export function stopsFor(battle: Battle, who: Fighter, snare: Snare): SnareStop[] {
  if (homeOf(who) !== 'party' || !mayTouch(who)) return [];
  const found = foundOf(battle.edition, snare);
  const all = isRolling(snare)
    ? [SLOWED]
    : snare.shut
      ? FORCED_OPEN
      : isSet(battle.edition, snare)
        ? stopsOf(battle.edition, snare).filter(({ after }) => after.some((id) => found.includes(id)))
        : [];
  return all.filter((stop) => couldStop(battle, who, stop) && isWithinReach(battle, who, snare, stop));
}

/** Whether a trap lets one of the party do something about it that does not set it off (see {@link stopsFor}). */
export function mayStop(battle: Battle, who: Fighter, snare: Snare): boolean {
  return stopsFor(battle, who, snare).some(({ springs }) => !springs);
}

/** The way of stopping a trap one does best by, none of those that set it off. */
export function bestStop(battle: Battle, who: Fighter, stops: readonly SnareStop[]): SnareStop | undefined {
  const chance = (stop: SnareStop): number => chanceOfStop(battle, who, stop);
  return stops.filter(({ springs }) => !springs).sort((a, b) => chance(b) - chance(a))[0];
}

/** How likely one way of stopping a trap comes off for somebody. */
export function chanceOfStop(battle: Battle, who: Fighter, stop: SnareStop): number {
  const asked = checkOf(battle, who, stop);
  return asked && stop.dc !== undefined ? chanceOfCheck(battle, who, asked, stop.dc) : 1;
}

/**
 * Has somebody do about a trap what one way of stopping it is, or what it does best by where none is given (see
 * {@link stopsFor}): with no roll where the books ask none, and setting it off where a slip does that and it slips.
 */
export function disarm(battle: Battle, snare: Snare, who: Fighter, draw: Draw, by?: SnareStopId): Beat[] {
  const stops = stopsFor(battle, who, snare);
  const stop = by === undefined ? bestStop(battle, who, stops) : stops.find(({ id }) => id === by);
  if (!stop) return [];
  const { id, dc } = stop;
  const name = calledSnare(snare.kind);
  const asked = checkOf(battle, who, stop);
  if (stop.springs)
    return [{ is: 'disarm', who: who.id, name, by: id, made: true }, ...spring(battle, snare, who, draw)];
  if (!asked || dc === undefined) {
    snare.off = true;
    const spike = stop.needs === 'spike' ? firstLeft(battle, SPIKES) : undefined;
    if (spike) takeGoods(battle, spike);
    return [{ is: 'disarm', who: who.id, name, by: id, made: true }];
  }
  const roll = rollCheck(battle, who, { ...asked, dc, name }, draw);
  const made = roll.total >= dc;
  const tried: Beat = { is: 'disarm', who: who.id, name, by: id, dc, roll, made };
  if (!made) return stop.slips ? [tried, ...spring(battle, snare, who, draw)] : [tried];
  if (id === 'hold-back') slowStone(snare);
  else if (snare.shut) {
    snare.cover = 'lid';
    shutLid(battle, snare, false);
  } else snare.off = true;
  return [tried];
}

/** The check a way of stopping a trap takes, or nothing where it takes none. */
function checkOf(battle: Battle, who: Fighter, { check, id }: SnareStop): CheckAsked | undefined {
  if (check === 'tools') return checkWithTools(battle, who);
  if (check === 'arcana') return { ability: 'int', skill: 'arcana' };
  if (check !== 'might') return undefined;
  const isLevered = id === 'pry' && hasGoodsAtHand(battle, who) && goodsLeft(battle, 'crowbar') > 0;
  return {
    ability: 'str',
    ...(battle.edition === '5.1' ? {} : { skill: 'athletics' }),
    ...(isLevered ? { better: 1 } : {}),
  };
}

/**
 * Whether somebody is near enough for a way of stopping a trap: beside what it is done to (see `SnareStop.where`), or
 * no farther off than a pole of the party’s is long, where all it takes is a knock.
 */
function isWithinReach(battle: Battle, who: Fighter, snare: Snare, { where, id, springs }: SnareStop): boolean {
  const { ground } = battle;
  const hasPole = springs === true && hasGoodsAtHand(battle, who) && goodsLeft(battle, 'pole') > 0;
  const feet = hasPole ? POLE_FEET : FEET_A_CELL;
  const isBy = (cells: readonly number[]): boolean => cells.length === 0 || isBeside(battle, who, cells, feet);
  const isIn = (who.up ?? 0) < 0 && pitUnder(battle, who) === snare;
  if (isIn && (where === 'within' || id === 'pry'))
    return (who.up ?? 0) >= -REACHED_UP_FEET && (where !== 'within' || canSeeAt(battle, who, who));
  switch (where) {
    case 'within':
      return false;
    case 'source':
      return isBy(snare.from === undefined ? snare.cells : [snare.from]);
    case 'stone':
      return isBy(cellsOfStone(ground, snare));
    case 'walls': {
      const path = pathOfDarts(battle, snare);
      return isBy([path[0], path[path.length - 1]]);
    }
    default:
      return isBy(snare.cells);
  }
}

/** Whether one of some cells is beside somebody, or no more than so many feet off, with nothing between the two. */
export function isBeside({ ground }: Battle, who: Fighter, cells: readonly number[], feet = FEET_A_CELL): boolean {
  return cells.some((at) => {
    const there = { at, span: 1 };
    return feetBetween(ground.grid, who, there) <= feet && hasLine(ground, who, there);
  });
}
