import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { flies, othersAbout } from '@axe/domain/rules5e/battle';
import {
  FEET_A_CELL,
  feetBetween,
  footprintOf,
  GROUND,
  groundIs,
  hasLine,
  hasRoom,
  isLevelWith,
  pitOf,
  type Place,
  type Stretch,
} from '@axe/domain/rules5e/battle-ground';
import { headroomOf } from '@axe/domain/rules5e/ceilings';
import { groundUnshut } from '@axe/domain/rules5e/shutting';

/**
 * How high up somebody that comes along with another is to be, once that one is so high `up`, having risen so many feet:
 * lifted by as many, or lowered; and on the ground with one that is down on that.
 */
export function heightAlong(one: Fighter, up = 0, rose = 0): number {
  const lifted = (one.up ?? 0) + rose;
  return up === 0 ? Math.min(0, lifted) : lifted;
}

/**
 * Where somebody that comes along with another is to be: so high up, or as near to that as it gets there, in the place
 * nearest to where it was that is within so many feet of the other, with room for it, nobody in it and a line to that
 * one; over a drop, or a fire, only as one on the wing bears it clear of that. Nothing where there is no such place.
 */
export function placeBeside(battle: Battle, one: Fighter, by: Fighter, reach: number, up: number): Place | undefined {
  const ground = groundUnshut(battle, one);
  const { grid } = ground;
  const { span, within } = one;
  const { up: height = 0 } = by;
  const isBorne = flies(by) && !flies(one);
  const pit = pitOf(ground, by) ?? pitOf(ground, one);
  const others = othersAbout(battle, one).map((other) => ({ other, cells: new Set(footprintOf(grid, other)) }));
  const between = (at: number): Stretch => {
    const cells = footprintOf(grid, { at, span });
    const isDown = pit !== undefined && cells.some((cell) => pit.cells.includes(cell));
    const isClear = isBorne && cells.some((cell) => groundIs(ground, cell, GROUND.gap));
    const floor = isDown ? 0 - pit.deep : isClear ? FEET_A_CELL : 0;
    return {
      low: Math.max(floor, height - reach - (span - 1) * FEET_A_CELL),
      high: Math.min(headroomOf(ground, { at, span }), height + (by.span - 1) * FEET_A_CELL + reach),
    };
  };
  const across = (at: number): number => (at % grid.cols) - (one.at % grid.cols);
  const down = (at: number): number => Math.floor(at / grid.cols) - Math.floor(one.at / grid.cols);
  let best: { place: Place; far: number } | undefined;
  for (let at = 0; at < ground.cells.length; at++) {
    if (feetBetween(grid, { at, span, up: by.up, within: by.within }, by) > reach) continue;
    const { low, high } = between(at);
    if (low > high) continue;
    const into = Math.min(Math.max(up, low), high);
    const far = Math.hypot(across(at), down(at), (into - up) / FEET_A_CELL);
    if (best && far >= best.far) continue;
    const spot = { at, span, up: into || undefined, within };
    const isTaken = others.some(
      ({ other, cells }) => isLevelWith(spot, other) && footprintOf(grid, spot).some((cell) => cells.has(cell))
    );
    if (isTaken || !hasRoom(ground, spot, flies(one) || into !== 0) || !hasLine(ground, by, spot)) continue;
    best = { place: { at, up: spot.up }, far };
  }
  return best?.place;
}
