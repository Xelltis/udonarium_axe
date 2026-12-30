import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import type { ThingInHand } from '@axe/domain/map-editor/thing-catalogue';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { wholeTurn } from '@axe/domain/map-editor/thing-hands';
import { cellColRow, type CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { cellCentre } from '@axe/domain/tabletop/map-grid';

/** How things are set down along the way a hand goes: one at a press, one to a cell, or strewn about. */
export const LAYINGS = ['one', 'row', 'strew'] as const;

export type Laying = (typeof LAYINGS)[number];

/** How things are strewn: how far round the hand, how thickly, how much larger or smaller each is, and whether each is turned its own way. */
export interface Strewing {
  /** In cells. */
  readonly radius: number;
  /** The share of the cells that take one. */
  readonly density: number;
  /** How far each may be off its size, as a share of it. */
  readonly jitter: number;
  readonly turns: boolean;
}

export const DEFAULT_STREWING: Strewing = { radius: 2, density: 0.35, jitter: 0.2, turns: true };

/** How far off the middle of its cell a strewn thing may stand, in cells either way. */
const SLIP = 0.3;

/** A cell of a board by its column and row, with its middle in cells. */
interface Cell extends MapSpot {
  readonly key: string;
}

function cellAt(at: MapSpot, grid: CellGrid): Cell | null {
  const index = cellIndexAt(grid, at.x * grid.sizePx, at.y * grid.sizePx);
  if (index < 0) return null;
  const { col, row } = cellColRow(grid, index);
  const middle = cellCentre({ x: col, y: row }, grid);
  return { key: `${col},${row}`, x: middle.x / grid.sizePx, y: middle.y / grid.sizePx };
}

/** The cells a hand comes over going straight from one point to another, in the order it does. */
export function cellsAlong(from: MapSpot, to: MapSpot, grid: CellGrid): Cell[] {
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) * 4));
  const passed = new Map<string, Cell>();
  for (let step = 0; step <= steps; step++) {
    const share = step / steps;
    const cell = cellAt({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share }, grid);
    if (cell) passed.set(cell.key, cell);
  }
  return [...passed.values()];
}

/** The cells whose middles lie within a radius of a point, or the one under it. */
export function cellsAbout(at: MapSpot, radius: number, grid: CellGrid): Cell[] {
  const found = new Map<string, Cell>();
  const reach = Math.ceil(radius);
  for (let dy = -reach; dy <= reach; dy += 0.5) {
    for (let dx = -reach; dx <= reach; dx += 0.5) {
      const cell = cellAt({ x: at.x + dx, y: at.y + dy }, grid);
      if (cell && Math.hypot(cell.x - at.x, cell.y - at.y) <= Math.max(radius, 0.71)) found.set(cell.key, cell);
    }
  }
  return [...found.values()];
}

/** The thing laid in a cell of a row: in the middle of it, or, for one an even number of cells wide, on its corner. */
export function laidInCell(thing: ThingInHand, cell: MapSpot, id: string): SceneThing {
  const off = (cells: number) => (Math.round(cells) > 0 && Math.round(cells) % 2 === 0 ? 0.5 : 0);
  const aside = thing.turn % 180 !== 0;
  const [wide, deep] = aside ? [thing.depth, thing.width] : [thing.width, thing.depth];
  return { ...thing, id, x: cell.x + off(wide), y: cell.y + off(deep) };
}

/** The thing strewn in a cell, or null where the lot falls to leave it empty; `random` gives numbers from 0 up to 1. */
export function strewnInCell(
  thing: ThingInHand,
  cell: MapSpot,
  { density, jitter, turns }: Strewing,
  random: () => number,
  id: string
): SceneThing | null {
  if (random() >= density) return null;
  const slip = () => (random() * 2 - 1) * SLIP;
  const by = 1 + (random() * 2 - 1) * jitter;
  return {
    ...thing,
    id,
    x: cell.x + slip(),
    y: cell.y + slip(),
    width: thing.width * by,
    depth: thing.depth * by,
    turn: turns ? wholeTurn(Math.floor(random() * 360)) : thing.turn,
    look: { ...thing.look, height: thing.look.height * by },
  };
}
