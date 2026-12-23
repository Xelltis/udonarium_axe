import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, footprintOf, gaitOn, type Leap } from '@axe/domain/rules5e/battle-ground';
import { feetLeft, hasCondition } from '@axe/domain/rules5e/conditions';
import { moverOf } from '@axe/domain/rules5e/gait';
import { isPaired } from '@axe/domain/rules5e/mounted';
import { othersInTheWay, stepsOf } from '@axe/domain/rules5e/walking';

/** The feet of moving a leap takes where it says nothing of that. */
const TAKES = 10;

/** How far something has a fighter leap at one bound, and the feet of moving that takes: so many, or those of its way. */
export interface Bound {
  feet?: number;
  costs?: number | 'way';
  /** The cells of those it comes down on as it leaps to a cell, where it may come down on others at all. */
  onto?: (at: number) => ReadonlySet<number>;
}

/**
 * The leaps a fighter may take at one bound with something that has it leap so far for so many feet of moving: straight
 * to a cell it may stop on, past walls, shut doors and whoever it may not pass by none, and over drops and traps alike;
 * or nothing for a cell it may not come to so. One that lies down, is down a drop, rides or is ridden, leaps nowhere; and none comes
 * down on others, nor goes past those, but one that leaps `onto` them.
 */
export function boundsOf(
  battle: Battle,
  fighter: Fighter,
  { feet: most = 0, costs = TAKES, onto }: Bound
): (at: number) => Leap | undefined {
  const { grid } = battle.ground;
  const mover = moverOf(fighter);
  const left = feetLeft(battle, fighter);
  const own = gaitOn(battle.ground, mover);
  if (hasCondition(fighter, 'prone') || isPaired(battle, fighter) || !own.isOpen(fighter.at)) return () => undefined;
  const others = othersInTheWay(battle, fighter);
  const { aloft } = stepsOf(battle, fighter, others);
  const air = gaitOn(battle.ground, { ...mover, flies: true, opens: false });
  const isOn = (cells: ReadonlySet<number>, at: number): boolean =>
    footprintOf(grid, { at, span: fighter.span }).some((cell) => cells.has(cell));
  return (at) => {
    const across = (at % grid.cols) - (fighter.at % grid.cols);
    const down = Math.floor(at / grid.cols) - Math.floor(fighter.at / grid.cols);
    const steps = Math.max(Math.abs(across), Math.abs(down));
    if (steps === 0 || steps * FEET_A_CELL > most || !own.isOpen(at)) return undefined;
    if ((!onto && isOn(others.taken, at)) || isOn(others.holes, at)) return undefined;
    const under = onto?.(at);
    const isShut = (cell: number): boolean =>
      footprintOf(grid, { at: cell, span: fighter.span }).some((one) => others.shut.has(one) && !under?.has(one));
    const cells = Array.from(
      { length: steps },
      (_, nth) =>
        fighter.at + Math.round((across * (nth + 1)) / steps) + Math.round((down * (nth + 1)) / steps) * grid.cols
    );
    let times = 1;
    for (const [nth, cell] of cells.entries()) {
      const before = cells[nth - 1] ?? fighter.at;
      if (!air.mayStep(before, cell) || isShut(cell)) return undefined;
      times = Math.max(times, aloft(before, cell));
    }
    const feet = (costs === 'way' ? steps * FEET_A_CELL : costs) * times;
    return feet > left ? undefined : { cells, gap: (steps - 1) * FEET_A_CELL, feet };
  };
}
