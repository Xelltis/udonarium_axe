import type { BandMood } from '@axe/domain/adventure/band-moods';
import { type Battle, type Fighter, isUp } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, hasLine, NEIGHBOURS, reachOf } from '@axe/domain/rules5e/battle-ground';
import { canSee, findsOut, passivePerceptionOf, traitOf } from '@axe/domain/rules5e/conditions';
import { startles } from '@axe/domain/rules5e/cries';
import { feelsStir } from '@axe/domain/rules5e/sensing';
import { hearsSound, type Sound } from '@axe/domain/rules5e/sounds';
import { cellColRow, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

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

/** What somebody of a band is about: one that has a head awake at all times is so while the rest of it sleeps. */
export function moodNow({ fighter, mood }: Watcher): BandMood {
  return mood === 'asleep' && traitOf(fighter, 'wakeful') ? 'guard' : mood;
}

/** Whether somebody of a band is awake (see {@link moodNow}). */
export function isAwake(watcher: Watcher): boolean {
  return moodNow(watcher) !== 'asleep';
}

/**
 * Whether a foe that has not been roused makes out one of the party from where it is.
 *
 * Somebody awake sees as far as there is light to see by, or as far as it sees in the dark, and no
 * farther than `within`. A sleeper is woken by whoever comes close. Neither makes out one who goes
 * quietly, unless it is the sharper of the two, or feels them stir through the ground. One that cries out as somebody
 * comes near does so however quietly they come (see `startles`).
 */
export function makesOut(battle: Battle, watcher: Watcher, hero: Fighter, within: number = NOTICED_FEET): boolean {
  const { fighter: foe } = watcher;
  const mood = moodNow(watcher);
  if (!isUp(foe) || !isUp(hero)) return false;
  if (startles(battle, foe, hero)) return true;
  if (!findsOut(battle, foe, hero, mood === 'asleep' ? ASLEEP_LESS : 0)) return false;
  const feet = feetBetween(battle.ground.grid, foe, hero);
  if (mood === 'asleep') return feet <= Math.min(within, WAKES_FEET) && hasLine(battle.ground, foe, hero);
  if (feet > within) return false;
  return (
    canSee(battle, foe, { ...hero, hidden: undefined }) ||
    (hasLine(battle.ground, foe, hero) && feelsStir(battle, foe, hero))
  );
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
export function hearsFight(battle: Battle, watcher: Watcher, from: readonly Fighter[]): boolean {
  const { fighter: foe } = watcher;
  if (!isUp(foe)) return false;
  const { feet } = reachOf(battle.ground, { at: foe.at, span: 1, opens: true }, HEARD_FEET);
  const near = Math.min(...from.map(({ at }) => feet[at]));
  if (!(near <= HEARD_FEET)) return false;
  const sharpness = passivePerceptionOf(battle, foe, 'hearing') - (moodNow(watcher) === 'asleep' ? ASLEEP_LESS : 0);
  return sharpness >= HEARD_FROM + near / FEET_A_CELL / 2;
}

/**
 * Whether somebody of a band comes to see what a loud sound was, woken by it or awake: one that hears it, from no
 * farther by the ways there are than a fight is heard.
 */
export function comesToSound(battle: Battle, fighter: Fighter, sound: Sound): boolean {
  if (!isUp(fighter) || !hearsSound(battle, fighter, sound)) return false;
  const { feet } = reachOf(battle.ground, { at: fighter.at, span: 1, opens: true }, HEARD_FEET);
  const { grid } = battle.ground;
  const { col, row } = cellColRow(grid, sound.at);
  const about = NEIGHBOURS.map(([dx, dy]) => cellIndexOf(grid, col + dx, row + dy)).filter((cell) => cell >= 0);
  return [sound.at, ...about].some((cell) => feet[cell] <= HEARD_FEET);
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
