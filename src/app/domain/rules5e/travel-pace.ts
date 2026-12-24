import { type Battle, type Fighter, homeOf, isUp } from '@axe/domain/rules5e/battle';
import {
  type BattleGround,
  FEET_A_CELL,
  feetBetween,
  type Footing,
  GROUND,
  groundIs,
} from '@axe/domain/rules5e/battle-ground';
import { speedOf } from '@axe/domain/rules5e/conditions';
import { mountOf } from '@axe/domain/rules5e/mounted';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';

/**
 * How fast a party goes about with no fight on, by either book: three paces of theirs, what each covers, and what each
 * does to how well they notice things on the way. Whoever goes quietly goes at a slow one.
 */

export const TRAVEL_PACES = ['slow', 'plain', 'fast'] as const;
export type TravelPace = (typeof TRAVEL_PACES)[number];

/** The feet each pace covers in a minute, the miles in an hour, and the miles in a day of eight hours. */
export const FEET_A_MINUTE: Readonly<Record<TravelPace, number>> = { slow: 200, plain: 300, fast: 400 };
export const MILES_AN_HOUR: Readonly<Record<TravelPace, number>> = { slow: 2, plain: 3, fast: 4 };
export const MILES_A_DAY: Readonly<Record<TravelPace, number>> = { slow: 18, plain: 24, fast: 30 };

/** The feet somebody covers in a minute that has more on it than it can carry, however it goes. */
export const LADEN_FEET_A_MINUTE = 50;

/** How much less of what is about them those in a hurry notice by themselves, by the older rules. */
const HURRIED_LESS = 5;

/** What a pace does to what somebody notices on the way: for it, against it, and so much less of it. */
export interface NoticingAt {
  readonly better: number;
  readonly worse: number;
  readonly less: number;
}

const AS_EVER: NoticingAt = { better: 0, worse: 0, less: 0 };

/** What a pace does to the checks of what those who keep it notice and make out of the wild. */
export function noticingAt(edition: RulesEdition, pace: TravelPace | undefined): NoticingAt {
  if (pace === undefined || pace === 'plain') return AS_EVER;
  if (edition === '5.1') return pace === 'fast' ? { ...AS_EVER, less: HURRIED_LESS } : AS_EVER;
  return pace === 'fast' ? { ...AS_EVER, worse: 1 } : { ...AS_EVER, better: 1 };
}

/** The pace somebody goes about at now (see `Battle.pace`), a slow one where it goes quietly; none for a foe or in a fight. */
export function paceOf({ pace }: Pick<Battle, 'pace'>, fighter: Fighter): TravelPace | undefined {
  if (pace === undefined || homeOf(fighter) !== 'party') return undefined;
  return fighter.hidden === undefined ? pace : 'slow';
}

/**
 * The pace a party that chose one can keep: by the newer rules a slow one while the speed of any of them is no more
 * than half of what it is by itself, whoever rides getting on by its mount alone.
 */
export function paceKept(battle: Battle, chosen: TravelPace): TravelPace {
  if (battle.edition === '5.1') return chosen;
  const isHeldUp = battle.fighters.some(
    (one) => homeOf(one) === 'party' && isUp(one) && !mountOf(battle, one) && isHalved(battle, one)
  );
  return isHeldUp ? 'slow' : chosen;
}

function isHalved(battle: Battle, one: Fighter): boolean {
  const { walk = 0, fly = 0 } = one.creature.speed;
  return speedOf(battle, one) * 2 <= Math.max(walk, fly);
}

/** The feet it is as good as to somebody to go straight from one space to another, twice as many over hard ground. */
export function feetOver(ground: BattleGround, from: Footing, to: Footing): number {
  const { cols } = ground.grid;
  const [across, down] = [(to.at % cols) - (from.at % cols), Math.floor(to.at / cols) - Math.floor(from.at / cols)];
  const steps = Math.max(Math.abs(across), Math.abs(down));
  let feet = feetBetween(ground.grid, from, to);
  for (let nth = 1; nth <= steps; nth++) {
    const cell = from.at + Math.round((across * nth) / steps) + Math.round((down * nth) / steps) * cols;
    if (groundIs(ground, cell, GROUND.rough)) feet += FEET_A_CELL;
  }
  return feet;
}

/**
 * How long it takes to go so many feet at a pace, in seconds, those who have more to carry than they can hardly getting
 * on at all.
 */
export function walkSeconds(feet: number, pace: TravelPace, isLaden = false): number {
  return feet <= 0 ? 0 : (feet / (isLaden ? LADEN_FEET_A_MINUTE : FEET_A_MINUTE[pace])) * 60;
}
