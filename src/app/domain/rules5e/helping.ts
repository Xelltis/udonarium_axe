import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isItsOwn, isUp } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween } from '@axe/domain/rules5e/battle-ground';
import { traitOf } from '@axe/domain/rules5e/conditions';
import { HELP } from '@axe/domain/rules5e/deed-names';
import { grant } from '@axe/domain/rules5e/harm';
import type { BoonGiven } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { SKILLS } from '@axe/domain/rules5e/skills';

/** What thieves’ tools go by where a skill or a tool is told. */
export const THIEVES_TOOLS = 'thieves-tools';
/** How near one is to be to help somebody with what they do, by a word or a hand. */
const NEAR_ENOUGH_FEET = 30;
/** What the older rules have one help with, being of use to somebody at it and nothing it takes a tool for. */
const TASKS = ['athletics', 'acrobatics', 'perception', 'investigation', 'medicine'] as const;

/** What help at a blow gives against whom it is struck: the edge to the first of the others of its side to strike. */
export const DISTRACTED: BoonGiven = { easyToHit: true, once: true, forFriends: true, until: 'sourceStart' };

/** Whether somebody is proficient in a skill, or with a tool. */
export function isVersedIn(fighter: Fighter, what: string): boolean {
  const { skills, tools } = fighter.creature;
  if (skills?.[what] !== undefined || tools?.[what] !== undefined) return true;
  return what === THIEVES_TOOLS && traitOf(fighter, 'thievesTools') !== undefined;
}

/**
 * The skills, and the tools, one may help another at a check with: by the newer rules what it is proficient in, one of
 * which it chooses; by the older whatever it could try alone, which takes being proficient only for a tool.
 */
export function helpedAtBy({ edition }: Pick<Battle, 'edition'>, fighter: Fighter): string[] {
  const skills = Object.keys(SKILLS);
  const known = edition === '5.1' ? [...TASKS] : skills.filter((skill) => isVersedIn(fighter, skill));
  return isVersedIn(fighter, THIEVES_TOOLS) ? [...known, THIEVES_TOOLS] : known;
}

/** Whether one may help another at a check it is about to make: one that is up, and near enough. */
export function mayAssist(battle: Battle, by: Fighter, target: Fighter): boolean {
  return target !== by && isUp(target) && feetBetween(battle.ground.grid, by, target) <= NEAR_ENOUGH_FEET;
}

/** Has one help another at a check with a skill or a tool: the next it makes with that before the helper’s next turn. */
export function assist(battle: Battle, by: Fighter, target: Fighter, at: string, draw: Draw): Beat[] {
  if (!mayAssist(battle, by, target) || !helpedAtBy(battle, by).includes(at)) return [];
  return grant(
    battle,
    target,
    { checksWellAt: [at], once: true, until: 'sourceStart' },
    { name: HELP, by: by.id },
    draw
  );
}

/**
 * Whether somebody of one’s side lends it a hand at what it does with thieves’ tools with no fight on, where there is
 * all the time for that: one beside it that would know what to do itself.
 */
export function isLentAHand(battle: Battle, fighter: Fighter): boolean {
  if (battle.turn !== '') return false;
  const knows = (one: Fighter): boolean =>
    isVersedIn(one, THIEVES_TOOLS) || (battle.edition !== '5.1' && isVersedIn(one, 'sleight-of-hand'));
  return battle.fighters.some(
    (one) =>
      one !== fighter &&
      one.side === fighter.side &&
      isItsOwn(one) &&
      feetBetween(battle.ground.grid, one, fighter) <= FEET_A_CELL &&
      knows(one)
  );
}
