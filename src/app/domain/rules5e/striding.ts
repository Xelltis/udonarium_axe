import { decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { foesOf, isUp, othersAbout } from '@axe/domain/rules5e/battle';
import {
  FEET_A_CELL,
  feetBetween,
  type Footing,
  footprintFor,
  footprintOf,
  hasRoom,
} from '@axe/domain/rules5e/battle-ground';
import { canSee, feetLeft } from '@axe/domain/rules5e/conditions';
import { inflict } from '@axe/domain/rules5e/harm';
import type { CreatureAction, HitEffect, SmallAction, Spell } from '@axe/domain/rules5e/rules-data';
import { CREATURE_SIZES } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { isKnownTo, mayStepTo, stepTo } from '@axe/domain/rules5e/walking';

/** How far one teleports by something that does not say. */
const STEP_FEET = 30;

/**
 * Whether a fighter may teleport to a cell by something it does: as far as that goes and to where it sees, from one
 * tree beside it to another, or anywhere at all it knows, as all of the board is to it.
 */
export function mayStepBy(battle: Battle, fighter: Fighter, action: SmallAction, at: number): boolean {
  const { distance = STEP_FEET, byTrees, anywhere, about = fighter.at } = action;
  if (byTrees !== undefined)
    return (
      at !== fighter.at && treesNear(battle, spotAt(fighter, at), byTrees, fighter) && isFreeFor(battle, fighter, at)
    );
  if (anywhere) return at !== fighter.at && isFreeFor(battle, fighter, at);
  if (feetBetween(battle.ground.grid, spotAt(fighter, about), spotAt(fighter, at)) > distance) return false;
  return mayStepTo(battle, fighter, at, about === fighter.at ? distance : Infinity);
}

function spotAt({ span }: Fighter, at: number): Footing {
  return { at, span };
}

/** Whether there is room for a fighter in a space of the ground that nobody stands in. */
export function isFreeFor(battle: Battle, fighter: Fighter, at: number): boolean {
  const { ground } = battle;
  const spot = spotAt(fighter, at);
  const taken = new Set(othersAbout(battle, fighter).flatMap((one) => footprintOf(ground.grid, one)));
  return hasRoom(ground, spot) && !footprintOf(ground.grid, spot).some((cell) => taken.has(cell));
}

/** Whether a space is beside a tree no farther than so many feet from another beside a fighter. */
function treesNear(battle: Battle, spot: Footing, apart: number, fighter: Fighter): boolean {
  const { grid, trees = [] } = battle.ground;
  const beside = (one: Footing) => (tree: Footing) => feetBetween(grid, one, tree) <= FEET_A_CELL;
  const large = trees.filter((tree) => tree.span >= fighter.span);
  const from = large.filter(beside(fighter));
  if (from.length < 1) return false;
  return large.filter(beside(spot)).some((to) => from.some((one) => one !== to && feetBetween(grid, one, to) <= apart));
}

/**
 * Whether there is what something that teleports a fighter takes: the feet of moving it costs still left, a use of it
 * in this turn where it has but one, and for one that goes from tree to tree a tree beside it.
 */
export function mayStride(battle: Battle, fighter: Fighter, action: CreatureAction): boolean {
  if (action.kind !== 'step') return true;
  const { byTrees, costs = 0, free, name } = action;
  if (free && fighter.spent.did?.includes(name)) return false;
  if (costs > 0 && feetLeft(battle, fighter) < costs) return false;
  const { grid, trees = [] } = battle.ground;
  return byTrees === undefined || trees.some((tree) => feetBetween(grid, fighter, tree) <= FEET_A_CELL);
}

/**
 * The cell a fighter best teleports to from tree to tree: the nearest to an enemy there is, and nearer than where it
 * is.
 */
export function strideNearer(battle: Battle, fighter: Fighter, action: SmallAction): number | undefined {
  return furthestBy(battle, fighter, action, -1);
}

/** The cell a fighter best flees to by something that teleports it: the farthest from its enemies there is. */
export function strideAway(battle: Battle, fighter: Fighter, action: SmallAction): number | undefined {
  return furthestBy(battle, fighter, action, 1);
}

function furthestBy(battle: Battle, fighter: Fighter, action: SmallAction, way: 1 | -1): number | undefined {
  const foes = foesOf(battle, fighter).filter(isUp);
  if (foes.length < 1) return undefined;
  const { grid } = battle.ground;
  const off = (at: number): number => way * Math.min(...foes.map((foe) => feetBetween(grid, spotAt(fighter, at), foe)));
  let best: number | undefined;
  let most = off(fighter.at);
  for (const at of battle.ground.cells.keys()) {
    if (off(at) <= most || !mayStepBy(battle, fighter, action, at)) continue;
    most = off(at);
    best = at;
  }
  return best;
}

/** Those of its side a fighter takes along as it teleports by something that lets it (see `SmallAction.brings`). */
export function takenAlong(battle: Battle, fighter: Fighter, { brings = 0 }: SmallAction): Fighter[] {
  const { grid } = battle.ground;
  return battle.fighters
    .filter((one) => one !== fighter && one.side === fighter.side && isUp(one) && canSee(battle, fighter, one))
    .filter((one) => feetBetween(grid, fighter, one) <= FEET_A_CELL)
    .slice(0, brings);
}

/** Has those a fighter took along come out as near as there is room to where it did. */
export function bringThrough(battle: Battle, fighter: Fighter, along: readonly Fighter[], draw: Draw): Beat[] {
  const { grid } = battle.ground;
  return along.flatMap((one) => {
    const off = (at: number): number => feetBetween(grid, spotAt(one, at), fighter);
    const [to] = [...battle.ground.cells.keys()]
      .filter((at) => isFreeFor(battle, one, at))
      .sort((a, b) => off(a) - off(b));
    return to === undefined || to === one.at ? [] : stepTo(battle, one, to, draw);
  });
}

/** What teleporting to where somebody stands already does to all who fail to come there. */
const BLOCKED: HitEffect = { damage: [{ dice: '4d6', type: 'force' }] };

/**
 * Whether a fighter may take another along as it teleports by a spell (see `Spell.brings`), once beside it: one of its
 * own side who is up to be willing, and no larger than it is where the spell says so.
 */
export function mayBring(fighter: Fighter, one: Fighter, brings: Spell['brings']): boolean {
  const sizeOf = ({ creature: { size } }: Fighter): number => CREATURE_SIZES.indexOf(size);
  return (
    one !== fighter &&
    one.side === fighter.side &&
    isUp(one) &&
    !(brings === 'noLarger' && sizeOf(one) > sizeOf(fighter))
  );
}

/** The one of an id beside a fighter that it may take along as it teleports by a spell, or nobody. */
export function broughtAlong(battle: Battle, fighter: Fighter, { brings }: Spell, id: string): Fighter[] {
  const { grid } = battle.ground;
  return battle.fighters.filter(
    (one) =>
      one.id === id && !!brings && mayBring(fighter, one, brings) && feetBetween(grid, fighter, one) <= FEET_A_CELL
  );
}

/**
 * Has a fighter teleport by a spell to a cell it need not see (see `mayStepTo`), with those it takes `along` coming out
 * beside it, each where it picks (see `placeBeside`). Where somebody nobody told it of is there already, or by the newer
 * rules where one of those is to come out, or there is no room for them there, all of them are harmed and stay where
 * they are; by the older ones those it takes come out as near as there is room.
 */
export function stepBlindly(
  battle: Battle,
  fighter: Fighter,
  at: number,
  spell: Spell,
  along: readonly Fighter[],
  draw: Draw
): Beat[] {
  const going = [fighter, ...along];
  const to = spotAt(fighter, at);
  const places = along.map((one) => ({ one, at: placeBeside(battle, fighter, one, to, spell) }));
  const isShut = places.some((one) => one.at === undefined || !isClearFor(battle, one.one, one.at, going));
  if (!isClearFor(battle, fighter, at, going) || (battle.edition !== '5.1' && isShut)) {
    const from = { name: spell.id, by: fighter.id };
    return going.flatMap((one) => inflict(battle, fighter, one, BLOCKED, from, { magical: true }, draw));
  }
  const beats = stepTo(battle, fighter, at, draw);
  if (fighter.at !== at) return beats;
  for (const { one, at: beside } of places) {
    const isFree = beside !== undefined && isFreeFor(battle, one, beside);
    if (!isFree) beats.push(...bringThrough(battle, fighter, [one], draw));
    else if (beside !== one.at) beats.push(...stepTo(battle, one, beside, draw));
  }
  return beats;
}

/** Whether nobody but those going there with it is in a space a fighter is to come out in, whoever knows of them. */
function isClearFor(battle: Battle, fighter: Fighter, at: number, going: readonly Fighter[]): boolean {
  const { grid } = battle.ground;
  const cells = new Set(footprintOf(grid, spotAt(fighter, at)));
  return !othersAbout(battle, fighter).some(
    (other) => !going.includes(other) && footprintFor(grid, fighter, other).some((cell) => cells.has(cell))
  );
}

/**
 * Where within 5 feet of the space a fighter teleports to one it takes along comes out: in any with room for that one,
 * clear of the fighter and of everybody its side knows of, whichever it picks; left to itself, the farthest from its
 * foes. Nowhere where there is none.
 */
function placeBeside(battle: Battle, fighter: Fighter, one: Fighter, to: Footing, spell: Spell): number | undefined {
  const { ground } = battle;
  const { grid } = ground;
  const known = othersAbout(battle, one).filter((other) => other !== fighter && isKnownTo(battle, fighter, other));
  const taken = new Set([to, ...known].flatMap((other) => footprintOf(grid, other)));
  const spots = [...ground.cells.keys()]
    .map((at) => spotAt(one, at))
    .filter((spot) => feetBetween(grid, spot, to) <= FEET_A_CELL && hasRoom(ground, spot))
    .filter((spot) => !footprintOf(grid, spot).some((cell) => taken.has(cell)));
  if (spots.length < 2) return spots[0]?.at;
  const foes = foesOf(battle, fighter).filter((foe) => known.includes(foe));
  const offOf = (spot: Footing): number => Math.min(...foes.map((foe) => feetBetween(grid, spot, foe)));
  const best = spots.reduce((far, spot) => (offOf(spot) > offOf(far) ? spot : far)).at;
  const about = { is: 'besides', who: fighter.id, at: one.id, name: spell.name, span: one.span, from: to.at } as const;
  const options = spots.map(({ at }) => ({ id: `${at}`, name: '', cell: at }));
  const pick = decide(battle, fighter, about, options, () => `${best}`);
  return pick === PASS ? best : Number(pick);
}
