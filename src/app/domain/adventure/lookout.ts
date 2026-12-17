import type { BandMood } from '@axe/domain/adventure/adventure-bands';
import { type Battle, type Fighter, isUp } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, hasLine, reachOf } from '@axe/domain/rules5e/battle-ground';
import { canSee, findsOut } from '@axe/domain/rules5e/conditions';

/**
 * The feet within which one of the party is made out by somebody awake. Short of how far there is to see
 * across a hall, so that the party sees a band before the band sees it, and meets one at a time: each is
 * worth a fight of its own.
 */
export const NOTICED_FEET = 40;
/** The same while a fight is going on, which hides much of what goes on about it. */
export const NOTICED_IN_FIGHT_FEET = 25;
/** The feet within which one of the party has as good as walked into a band that is holding back from a fight. */
export const AT_HAND_FEET = 10;
/** The feet within which somebody going by wakes a sleeper. */
const WAKES_FEET = 15;
/** How much less a sleeper makes out than one awake. */
const ASLEEP_LESS = 5;
/** The feet across which a fight is heard, going round by the doors rather than through the walls. */
const HEARD_FEET = 60;
/** How good an ear has to be to hear a fight right beside it. */
const HEARD_FROM = 8;

/** A creature keeping a lookout, or sleeping through it. */
export interface Watcher {
  readonly fighter: Fighter;
  readonly mood: BandMood;
}

/**
 * Whether a foe that has not been roused makes out one of the party from where it is.
 *
 * Somebody awake sees as far as there is light to see by, or as far as it sees in the dark, and no
 * farther than `within`. A sleeper is woken by whoever comes close. Neither makes out one who goes
 * quietly, unless it is the sharper of the two.
 */
export function makesOut(
  battle: Battle,
  { fighter: foe, mood }: Watcher,
  hero: Fighter,
  within: number = NOTICED_FEET
): boolean {
  if (!isUp(foe) || !isUp(hero)) return false;
  if (!findsOut(foe, hero, mood === 'asleep' ? ASLEEP_LESS : 0)) return false;
  const feet = feetBetween(battle.ground.grid, foe, hero);
  if (mood === 'asleep') return feet <= Math.min(within, WAKES_FEET) && hasLine(battle.ground, foe, hero);
  return feet <= within && canSee(battle, foe, { ...hero, hidden: undefined });
}

/**
 * How many steps of a way one of the party takes before somebody makes it out, or null where nobody
 * does. The cell the way begins on is where it stands already, and is not asked about.
 */
export function stepsUnseen(
  battle: Battle,
  watchers: readonly Watcher[],
  hero: Fighter,
  way: readonly number[]
): number | null {
  for (let step = 1; step < way.length; step++) {
    const there = { ...hero, at: way[step] };
    if (watchers.some((watcher) => makesOut(battle, watcher, there))) return step;
  }
  return null;
}

/**
 * Whether a foe hears a fight from where it is: the farther off by the ways there are to it, the better
 * an ear it takes. A sleeper hears it no better than it would notice anything.
 */
export function hearsFight(battle: Battle, { fighter: foe, mood }: Watcher, from: readonly Fighter[]): boolean {
  if (!isUp(foe)) return false;
  const { feet } = reachOf(battle.ground, { at: foe.at, span: 1, opens: true }, HEARD_FEET);
  const near = Math.min(...from.map(({ at }) => feet[at]));
  if (!(near <= HEARD_FEET)) return false;
  const sharpness = foe.creature.passivePerception - (mood === 'asleep' ? ASLEEP_LESS : 0);
  return sharpness >= HEARD_FROM + near / FEET_A_CELL / 2;
}

/** A band that would come into a fight. */
export interface Comer {
  readonly id: string;
  /** What beating it is worth. */
  readonly worth: number;
  /** Whether one of the party stands right before it. */
  readonly isAtHand: boolean;
}

/**
 * Those of the bands that would come into a fight that do so now, each in its turn: as many as leave the
 * enemies on their feet worth no more than `most` together, `standing` being what those in it already are.
 * The rest hold back until there are fewer, for a fight to be as hard as it is meant to be and no harder.
 * Somebody always begins one, and nobody holds back from whoever has walked right up to them.
 */
export function comingIn(comers: readonly Comer[], standing: number, most: number): string[] {
  let worth = standing;
  return comers
    .filter((comer) => {
      const comes = worth <= 0 || comer.isAtHand || worth + comer.worth <= most;
      if (comes) worth += comer.worth;
      return comes;
    })
    .map(({ id }) => id);
}
