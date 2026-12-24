import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import { ENCOUNTER_GRADES, type EncounterGrade } from '@axe/domain/rules5e/encounter-grades';
import { worthOf } from '@axe/domain/rules5e/lairs';
import { sizeMet } from '@axe/domain/rules5e/own-shapes';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { CELLS_OF_SIZE } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** The experience a fight may be worth for each of the party, by their level and by how hard it is meant to be. */
const BUDGET: readonly (readonly [number, number, number])[] = [
  [50, 75, 100],
  [100, 150, 200],
  [150, 225, 400],
  [250, 375, 500],
  [500, 750, 1100],
  [600, 1000, 1400],
  [750, 1300, 1700],
  [1000, 1700, 2100],
  [1300, 2000, 2600],
  [1600, 2300, 3100],
  [1900, 2900, 4100],
  [2200, 3700, 4700],
  [2600, 4200, 5400],
  [2900, 4900, 6200],
  [3300, 5400, 7800],
  [3800, 6100, 9800],
  [4500, 7200, 11700],
  [5000, 8700, 14200],
  [5500, 10700, 17200],
  [6400, 13200, 22000],
];

/** What a fight may be worth to a party, each of them counted at their own level. */
export function budgetOf(levels: readonly number[], grade: EncounterGrade): number {
  const at = ENCOUNTER_GRADES.indexOf(grade);
  return levels.reduce((sum, level) => sum + BUDGET[Math.min(20, Math.max(1, Math.floor(level))) - 1][at], 0);
}

/** What a band of monsters is picked by. */
export interface EncounterWish {
  budget: number;
  /** The levels of the party. */
  levels: readonly number[];
  types: readonly CreatureType[];
  /** A monster's whole id, whole words of it, or its tags, that let it in though its type does not. */
  also?: readonly string[];
  /** The most cells across that have room where they are to stand. */
  span: number;
  /** The most there is room for. */
  most?: number;
  /** Whether one of them is to stand out above the rest, and is met in its lair. */
  boss?: boolean;
}

/** Whether a monster can fight on dry land by itself, with something the rules here can do. */
export function canBeMet(monster: Creature): boolean {
  const onLand = Math.max(monster.speed.walk ?? 0, monster.speed.fly ?? 0);
  if (monster.xp <= 0 || onLand < 10 || (monster.speed.swim ?? 0) >= onLand * 2) return false;
  return (monster.actions ?? []).some((one) => (one.kind === 'attack' && one.hit !== undefined) || one.kind === 'save');
}

/**
 * Picks a band of monsters worth as much as a fight may be, without going over.
 *
 * No more than three sorts of them, no more than two for each of the party, and none that is far
 * past the party's level. The same draws pick the same band.
 */
export function pickEncounter(monsters: readonly Creature[], wish: EncounterWish, draw: Draw): Creature[] {
  const level = Math.max(1, ...wish.levels);
  const most = Math.min(wish.most ?? 99, Math.max(1, wish.levels.length * 2));
  const hardest = level + (wish.boss ? 2 : 0);
  const worth = (one: Creature): number => worthOf(one, wish.boss === true);
  const fits = monsters.filter(
    (one) =>
      canBeMet(one) &&
      CELLS_OF_SIZE[sizeMet(one)] <= wish.span &&
      (wish.types.includes(one.type) || isAlso(one, wish.also)) &&
      one.cr <= Math.max(0.5, hardest) &&
      worth(one) <= wish.budget
  );
  if (fits.length === 0) return [];
  const leaderFloor = wish.boss ? 0.45 : 0.18;
  const leaders = fits.filter((one) => worth(one) >= wish.budget * leaderFloor);
  const leader = pick(leaders.length > 0 ? leaders : topOf(fits, worth), draw);
  const band = [leader];
  let left = wish.budget - worth(leader);
  const kin = fits.filter((one) => one.type === leader.type && one.id !== leader.id && worth(one) <= worth(leader));
  const sorts = [leader, ...(wish.boss ? [] : [leader])];
  if (kin.length > 0) sorts.push(pick(kin, draw));
  if (kin.length > 2 && draw() < 0.35) sorts.push(pick(kin, draw));
  const follow = wish.boss ? sorts.slice(1) : sorts;
  while (band.length < most) {
    const open = (follow.length > 0 ? follow : [leader]).filter((one) => worth(one) <= left);
    if (open.length === 0) break;
    const next = pick(open, draw);
    band.push(next);
    left -= worth(next);
  }
  return band;
}

function isAlso(monster: Creature, words: readonly string[] | undefined): boolean {
  if (!words) return false;
  const parts = monster.id.split('-');
  return words.some((word) => word === monster.id || parts.includes(word) || (monster.tags?.includes(word) ?? false));
}

function topOf(monsters: readonly Creature[], worth: (one: Creature) => number): Creature[] {
  const most = Math.max(...monsters.map(worth));
  return monsters.filter((one) => worth(one) >= most * 0.5);
}

function pick<T>(list: readonly T[], draw: Draw): T {
  return list[Math.min(list.length - 1, Math.floor(draw() * list.length))];
}

/** What beating a band is worth to each of so many. */
export function xpEach(monsters: readonly Pick<Creature, 'xp'>[], party: number): number {
  if (party <= 0) return 0;
  return Math.floor(monsters.reduce((sum, one) => sum + one.xp, 0) / party);
}
