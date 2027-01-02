import { aroundCell } from '@axe/domain/map-editor/rooms';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import { cellCenterOf, type CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';

/** How far a tower reaches from the cell in its middle to those its wall goes over, at least and at most, in cells. */
export const TOWER_REACH = { least: 4, most: 9 } as const;

/** One side of a tower: the cells its wall goes over there, the one in the middle of them, and the way out over it. */
interface TowerSide {
  readonly cells: readonly number[];
  readonly middle: number;
  /** The way out over it, as far as to the next cell past it there is, in table pixels. */
  readonly out: MapSpot;
  /** The cells of the wall aslant from this side to the next round, where there are any. */
  readonly corner: readonly number[];
}

/**
 * The shape of a tower over the board, by the cells its walls go over: as round as walls that run straight make it, of
 * eight sides over squares and of six on hexes, with a small tower for its stair against the side it was drawn toward.
 */
export class TowerHull {
  /** The cells the wall of the tower goes over, that between it and its stair among them. */
  readonly wall: ReadonlySet<number> = new Set();
  /** The cells within that. */
  readonly within: ReadonlySet<number> = new Set();
  /** The cells within the small tower of its stair, and those of the wall of that which are of none of the tower. */
  readonly shaft: ReadonlySet<number> = new Set();
  readonly turret: ReadonlySet<number> = new Set();
  /** The cell of the wall of the small tower furthest out, and the way out to it from the tower. */
  readonly slit: number = -1;
  readonly out: MapSpot = { x: 0, y: 0 };
  /** The cell of its wall one goes through to the stair, and the one it is come into by from out of doors. */
  readonly landing: number = -1;
  readonly entry: number = -1;
  /** The cells of its wall windows are let into: the middle of every side that has neither door. */
  readonly lights: readonly number[] = [];
  /** Whether all of it lies on the board. */
  readonly isOnBoard: boolean = false;

  constructor(
    grid: CellGrid,
    readonly middle: number,
    readonly reach: number,
    toward: MapSpot
  ) {
    const ways = waysFrom(grid, middle);
    if (!ways) return;
    const at = cellCenterOf(grid, middle);
    /** The cell so many steps from the middle one way and so many the next way round. */
    const cellAt = (way: number, out: number, aside: number) => {
      const [a, b] = [ways[way % ways.length], ways[(way + 1) % ways.length]];
      return cellIndexAt(grid, at.x + a.x * out + b.x * aside, at.y + a.y * out + b.y * aside);
    };
    const sides = isHexGrid(grid.type) ? sidesOfSix(reach, ways, cellAt) : sidesOfEight(reach, ways, cellAt);
    const wall = new Set(sides.flatMap(({ cells, corner }) => [...cells, ...corner]));
    const dot = ({ out }: TowerSide) => (out.x * toward.x + out.y * toward.y) / Math.hypot(out.x, out.y);
    const held = sides.reduce((best, side) => (dot(side) > dot(best) + 1e-6 ? side : best));
    const far = sides[(sides.indexOf(held) + sides.length / 2) % sides.length];
    const past = cellCenterOf(grid, Math.max(0, held.middle));
    /**
     * The cell so far out from the middle of the side the stair is at, and so many cells to the left of whoever goes
     * out to it.
     */
    const outAt = (times: number, left = 0) =>
      cellIndexAt(
        grid,
        past.x + held.out.x * times + held.out.y * left,
        past.y + held.out.y * times - held.out.x * left
      );
    // Whoever climbs the stair goes round its post by four cells of squares, coming onto it beside the last of them, or by
    // the six round one on hexes.
    const well = outAt(1);
    const isHex = isHexGrid(grid.type);
    const shaft = new Set(
      isHex ? [well, ...aroundCell(grid, Math.max(0, well))] : [well, outAt(1, 1), outAt(2), outAt(2, 1)]
    );
    const round = new Set(
      [...shaft].flatMap((cell) => aroundCell(grid, Math.max(0, cell))).filter((cell) => !shaft.has(cell))
    );
    const isWhole = !wall.has(-1) && !shaft.has(-1) && shaft.size === (isHex ? 7 : 4) && round.size === 12;
    if (!isWhole) return;

    const within = new Set([middle]);
    for (const cell of within) {
      for (const near of besideCell(grid, cell)) if (near >= 0 && !wall.has(near)) within.add(near);
    }
    this.wall = wall;
    this.within = within;
    this.shaft = shaft;
    this.turret = new Set([...round].filter((cell) => !wall.has(cell)));
    this.slit = outAt(isHex ? 2 : 3);
    this.out = held.out;
    this.landing = held.middle;
    this.entry = far.middle;
    this.lights = sides.flatMap((side) => [
      ...(side === held || side === far ? [] : [side.middle]),
      ...(side.corner.length > 0 ? [side.corner[Math.floor((side.corner.length - 1) / 2)]] : []),
    ]);
    this.isOnBoard = true;
  }

  /** All the cells the tower takes, the small one for its stair among them. */
  get cells(): ReadonlySet<number> {
    return this.isOnBoard ? new Set([...this.wall, ...this.within, ...this.turret, ...this.shaft]) : new Set();
  }
}

/** The ways from a cell to those beside it, in their order round it, in table pixels; null for one at the edge of the board. */
function waysFrom(grid: CellGrid, cell: number): MapSpot[] | null {
  const beside = cell < 0 ? [] : besideCell(grid, cell);
  if (beside.length < 1 || beside.some((near) => near < 0)) return null;
  const at = cellCenterOf(grid, cell);
  return beside
    .map((near) => {
      const to = cellCenterOf(grid, near);
      return { x: to.x - at.x, y: to.y - at.y };
    })
    .sort((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));
}

type CellAt = (way: number, out: number, aside: number) => number;

/** The sides of a tower over squares: four along the lines of cells, and four aslant between those, each as a stair. */
function sidesOfEight(reach: number, ways: readonly MapSpot[], cellAt: CellAt): TowerSide[] {
  // As near to sides all of a length as whole cells come.
  const half = Math.max(2, Math.min(reach - 2, Math.round(reach * Math.tan(Math.PI / 8) - 0.5)));
  const steps = reach - half;
  return ways.map((out, way) => ({
    cells: Array.from({ length: 2 * half + 1 }, (_, at) => cellAt(way, reach, at - half)),
    middle: cellAt(way, reach, 0),
    out,
    corner: Array.from({ length: steps }, (_, step) => [
      cellAt(way, reach - step, half + 1 + step),
      ...(step < steps - 1 ? [cellAt(way, reach - step - 1, half + 1 + step)] : []),
    ]).flat(),
  }));
}

/** The sides of a tower on hexes, each along a line of them. */
function sidesOfSix(reach: number, ways: readonly MapSpot[], cellAt: CellAt): TowerSide[] {
  return ways.map((one, way) => {
    const next = ways[(way + 1) % ways.length];
    return {
      cells: Array.from({ length: reach + 1 }, (_, at) => cellAt(way, reach - at, at)),
      middle: cellAt(way, reach - Math.floor(reach / 2), Math.floor(reach / 2)),
      ...{ out: { x: one.x + next.x, y: one.y + next.y }, corner: [] },
    };
  });
}
