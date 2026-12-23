import { type Battle, type StandingWall, wallStandsOn } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, type Footing, GROUND, groundIs, pitOf } from '@axe/domain/rules5e/battle-ground';

/**
 * How a ramp goes down into an open pit: how many feet long it is from the brink to the floor of that, and how many
 * feet of moving each foot up it takes.
 */
export interface RampDown {
  readonly feet: number;
  readonly each: 1 | 2;
}

/**
 * How a ramp goes that begins at the first of some cells in a row, on the brink of an open pit, and comes down over the
 * rest, all of them of that pit; nothing where they are no such cells. One steeper than it is long is twice as hard to
 * go up, as steep stairs are.
 */
export function rampAlong({ ground }: Battle, run: readonly number[]): RampDown | undefined {
  const [brink, ...down] = run;
  const pit = ground.pits?.find(({ cells }) => cells.includes(down[0]));
  const isDown = (cell: number): boolean => pit?.cells.includes(cell) === true && groundIs(ground, cell, GROUND.gap);
  if (!pit || groundIs(ground, brink, GROUND.solid | GROUND.gap) || !down.every(isDown)) return undefined;
  const along = down.length * FEET_A_CELL;
  return { feet: Math.hypot(along, pit.deep), each: along >= pit.deep ? 1 : 2 };
}

/**
 * How many feet of moving each foot up out of the pit it is down in takes a fighter on foot by a ramp there, which it
 * goes up whatever the walls of that are like; nothing where there is none, or not all of it stands.
 */
export function rampUnder(battle: Battle, space: Footing): 1 | 2 | undefined {
  return easiestOf(rampsIn(battle, space));
}

/**
 * How many feet of moving each foot down takes one that steps from the brink of a pit on to the top of a ramp there, or
 * nothing where the space down in the pit it steps to is at the top of none.
 */
export function rampFrom(battle: Battle, brink: Footing, space: Footing): 1 | 2 | undefined {
  const { grid } = battle.ground;
  const isAtTop = ({ from: at }: Slopes): boolean =>
    [brink, space].every((one) => feetBetween(grid, { at, span: 1 }, { ...one, up: 0 }) <= FEET_A_CELL);
  return easiestOf(rampsIn(battle, space).filter(isAtTop));
}

type Slopes = NonNullable<StandingWall['slopes']>;

/** The ramps down into the pit a space is down in, all of which stand. */
function rampsIn({ ground, standing }: Battle, space: Footing): Slopes[] {
  const pit = pitOf(ground, space);
  if (!pit) return [];
  return standing.flatMap(({ wall }) =>
    wall?.slopes &&
    wallStandsOn(wall).length === wall.cells.length &&
    wall.cells.every((cell) => pit.cells.includes(cell))
      ? [wall.slopes]
      : []
  );
}

function easiestOf(ramps: readonly Slopes[]): 1 | 2 | undefined {
  return ramps.length > 0 ? (Math.min(...ramps.map(({ each }) => each)) as 1 | 2) : undefined;
}
