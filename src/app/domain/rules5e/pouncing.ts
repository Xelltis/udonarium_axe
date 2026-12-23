import { type Battle, type Beat, type Fighter, isUp } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, footprintOf, type Leap, type Place } from '@axe/domain/rules5e/battle-ground';
import type { Aim, Use } from '@axe/domain/rules5e/blows';
import { doSave } from '@axe/domain/rules5e/blows';
import { boundsOf } from '@axe/domain/rules5e/bounding';
import { sharingWith } from '@axe/domain/rules5e/entering';
import { isNoLarger } from '@axe/domain/rules5e/fit-for';
import type { LeapOnto, SaveAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { walk } from '@axe/domain/rules5e/walking';

/**
 * The leaps a fighter may take onto others with something it does by coming down on them (see `LeapOnto`): to a cell
 * where it would share the space of one it may come down on, by the way it might leap there with nobody in it.
 */
export function landingsOf(battle: Battle, fighter: Fighter, onto: LeapOnto): (at: number) => Leap | undefined {
  const { least = 0, most, costs = 'way', noLarger } = onto;
  const { grid } = battle.ground;
  const thereAt = (at: number): Place => ({ at, up: fighter.up });
  const under = (at: number): ReadonlySet<number> =>
    new Set(sharingWith(battle, fighter, thereAt(at)).flatMap((one) => footprintOf(grid, one)));
  const leapTo = boundsOf(battle, fighter, { feet: most, costs, onto: under });
  return (at) => {
    if (!sharingWith(battle, fighter, thereAt(at)).some((one) => isNoLarger(one, noLarger))) return undefined;
    const leap = leapTo(at);
    return leap && leap.cells.length * FEET_A_CELL >= least ? leap : undefined;
  };
}

/** The cells from which a fighter would share the space of another. */
export function cellsOver(battle: Battle, { span }: Fighter, other: Fighter): number[] {
  const { cols } = battle.ground.grid;
  const steps = Array.from({ length: span }, (_, nth) => nth);
  const cells = footprintOf(battle.ground.grid, other).flatMap((cell) =>
    steps.flatMap((across) => (cell % cols < across ? [] : steps.map((down) => cell - across - down * cols)))
  );
  return [...new Set(cells)].filter((cell) => cell >= 0);
}

/**
 * Has a fighter leap onto others and do to all of them there what it does by that, unless something keeps it from
 * coming down where it meant to.
 */
export function pounce(
  battle: Battle,
  fighter: Fighter,
  action: SaveAction & { onto: LeapOnto },
  { at }: Aim,
  as: Use['as'],
  draw: Draw
): Beat[] {
  const leap = at === undefined ? undefined : landingsOf(battle, fighter, action.onto)(at);
  if (!leap) return [];
  const beats = walk(battle, fighter, [fighter.at, ...leap.cells], leap.feet, draw, { bound: leap });
  if (fighter.at !== at || !isUp(fighter)) return beats;
  const targets = sharingWith(battle, fighter).map(({ id }) => id);
  return [...beats, ...doSave(battle, fighter, action, { targets }, as, draw)];
}
