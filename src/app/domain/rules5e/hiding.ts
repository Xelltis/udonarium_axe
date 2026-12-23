import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import type { RollShown } from '@axe/domain/rules5e/battle';
import {
  type Battle,
  type Beat,
  boonsOf,
  type Fighter,
  foesOf,
  isTagged,
  isUp,
  othersAbout,
} from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, GROUND, groundIs, standsBetween } from '@axe/domain/rules5e/battle-ground';
import { canSee, canSeeAt, hasCondition, speedOf, traitOf } from '@axe/domain/rules5e/conditions';
import { SOFT_FOOTED } from '@axe/domain/rules5e/gear-kit';
import { isUnderwater } from '@axe/domain/rules5e/immersion';
import { isBright } from '@axe/domain/rules5e/light-sources';
import { CREATURE_SIZES, type CreatureAction, type QuickAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { isLoud } from '@axe/domain/rules5e/wearing';

/** What a check to hide has to come to by the newer rules, whoever is about. */
export const HIDES_AT = 15;

/** What somebody's going unseen is rolled as, for the worse in armour that clanks and for the better on soft feet. */
export function rollToHide(battle: Battle, fighter: Fighter, draw: Draw, dc?: number): RollShown {
  const has = (tag: string): number => (isTagged(fighter, tag) ? 1 : 0);
  const isSlow = traitOf(fighter, 'sneaksSlowly') !== undefined && goesSlowly(battle, fighter);
  const better = has(SOFT_FOOTED) + (isCamouflaged(battle, fighter) ? 1 : 0) + (isSlow ? 1 : 0);
  return rollCheck(
    battle,
    fighter,
    { ability: 'dex', skill: 'stealth', dc, better, worse: isLoud(fighter) ? 1 : 0 },
    draw
  );
}

/** Whether a fighter has moved no more than half as far as it may in the turn. */
function goesSlowly(battle: Battle, fighter: Fighter): boolean {
  return fighter.spent.feet * 2 <= speedOf(battle, fighter);
}

/** Whether a creature is where its hide or its coat is hard to tell from what is about it (see `BoonGiven.blendsIn`). */
function isCamouflaged(battle: Battle, fighter: Fighter): boolean {
  return boonsOf(fighter).some(({ blendsIn }) =>
    blendsIn === 'water' ? isUnderwater(battle, fighter) : blendsIn !== undefined && blendsIn === battle.ground.land
  );
}

/**
 * Hides a fighter that no enemy has in sight, as well as its check comes to (see `lieInWait`). Nothing is rolled for one
 * who is seen.
 */
export function hide(battle: Battle, fighter: Fighter, draw: Draw): Beat {
  if (!isOutOfSight(battle, fighter)) return { is: 'hide', who: fighter.id, total: 0, failed: 'seen' };
  return lieInWait(battle, fighter, draw);
}

/** Hides a fighter that nobody can see as well as its check comes to, which by the newer rules may come to too little. */
export function lieInWait(battle: Battle, fighter: Fighter, draw: Draw): Beat & { is: 'hide' } {
  const { id: who } = fighter;
  const dc = battle.edition === '5.1' ? undefined : HIDES_AT;
  const roll = rollToHide(battle, fighter, draw, dc);
  const isShort = dc !== undefined && roll.total < dc;
  if (!isShort) fighter.hidden = roll.total;
  return { is: 'hide', who, total: roll.total, roll, ...(dc && { dc }), ...(isShort && { failed: 'short' }) };
}

/** Whether something solid stands right beside a fighter that hides all of it from the other side, such as a wall. */
export function isBesideWall({ ground }: Battle, fighter: Fighter): boolean {
  const { grid, cells } = ground;
  return cells.some(
    (_, at) =>
      groundIs(ground, at, GROUND.solid) &&
      groundIs(ground, at, GROUND.opaque) &&
      !groundIs(ground, at, GROUND.barred) &&
      feetBetween(grid, fighter, { at, span: 1 }) <= FEET_A_CELL
  );
}

/** Whether no enemy with its wits about it has a fighter in sight, so that it may hide. */
export function isOutOfSight(battle: Battle, fighter: Fighter): boolean {
  return !foesOf(battle, fighter).some(
    (foe) =>
      !hasCondition(foe, 'unconscious') && hasInSight(battle, foe, fighter) && !isBehindSomebody(battle, fighter, foe)
  );
}

/**
 * Whether an enemy sees a fighter, however quiet that has been. By the older rules one that is invisible may hide
 * anywhere, where the newer have it out of sight for what is about it alone.
 */
function hasInSight(battle: Battle, foe: Fighter, fighter: Fighter): boolean {
  if (battle.edition !== '5.1') return canSeeAt(battle, foe, fighter);
  return canSee(battle, foe, { ...fighter, hidden: undefined });
}

/** Whether one who is quiet by nature is out of an enemy's sight behind somebody larger. */
function isBehindSomebody(battle: Battle, fighter: Fighter, foe: Fighter): boolean {
  if (!traitOf(fighter, 'naturallyStealthy')) return false;
  const sizeOf = ({ creature: { size } }: Fighter): number => CREATURE_SIZES.indexOf(size);
  return othersAbout(battle, fighter).some(
    (one) =>
      one !== foe && isUp(one) && sizeOf(one) > sizeOf(fighter) && standsBetween(battle.ground.grid, foe, fighter, one)
  );
}

/** Running, slipping out of reach and hiding, as a bonus action. */
export const DASH: CreatureAction = { kind: 'move', name: 'Dash', text: '', move: 1 };
export const SLIP: CreatureAction = { kind: 'slip', name: 'Disengage', text: '' };
export const HIDE: CreatureAction = { kind: 'hide', name: 'Hide', text: '' };

/** Each of what anybody may do as an action that some may do as a bonus action. */
const QUICK_ACTIONS: Readonly<Record<QuickAction, CreatureAction>> = { dash: DASH, slip: SLIP, hide: HIDE };

/** What a fighter may do as a bonus action that others take an action for, by its nature or its training, as it is now. */
export function quicklyDone(battle: Battle, fighter: Fighter): CreatureAction[] {
  const ways = [
    ...boonsOf(fighter).flatMap(({ quickly }) => quickly ?? []),
    ...(fighter.creature.bonus ?? []).flatMap((one) => (one.kind === 'takes' && one.quickly) || []),
  ];
  const done = ways.filter(({ inDim }) => !inDim || !isBright(battle, fighter)).flatMap(({ takes }) => takes);
  if (traitOf(fighter, 'aggressive') || boonsOf(fighter).some(({ dash }) => dash)) done.push('dash');
  return [...new Set(done)].map((what) => QUICK_ACTIONS[what]);
}
