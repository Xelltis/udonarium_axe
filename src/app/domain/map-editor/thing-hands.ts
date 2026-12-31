import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { cellColRow, type CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { cellCentre } from '@axe/domain/tabletop/map-grid';

/** A point of a map, in cells from the top left corner of the board. */
export interface MapSpot {
  readonly x: number;
  readonly y: number;
}

/** How a thing stands on a map: its middle and how far it is turned. */
export interface ThingStand extends MapSpot {
  readonly turn: number;
}

/** What of a thing where it comes to stand is worked out from. */
export type ThingShape = Pick<SceneThing, 'width' | 'depth' | 'turn'>;

/** How far a thing let go on squares is brought to the nearest of, in cells. */
const STEP = 0.5;
/** How far the face of a wall is from the middle of the cells it stands on, in cells. */
const WALL_HALF = 0.2;
/** The air left between a thing and the wall it stands with its back to, in cells. */
const WALL_AIR = 0.02;

const DEGREES = Math.PI / 180;

/** Takes a point round a middle, by degrees clockwise. */
function turned(at: MapSpot, deg: number): MapSpot {
  const cos = Math.cos(deg * DEGREES);
  const sin = Math.sin(deg * DEGREES);
  return { x: at.x * cos - at.y * sin, y: at.x * sin + at.y * cos };
}

/** Whether a point lies on a thing, as it is turned, or within `slack` cells of it. */
export function isOnThing(thing: SceneThing, at: MapSpot, slack = 0): boolean {
  const own = turned({ x: at.x - thing.x, y: at.y - thing.y }, -thing.turn);
  return Math.abs(own.x) <= thing.width / 2 + slack && Math.abs(own.y) <= thing.depth / 2 + slack;
}

/**
 * The thing a press at a point takes hold of, or null for bare ground: the smallest of those lying
 * under it, so that a cup is taken off the table it stands on and a chest out of the room it is in,
 * and of two alike the one set down later. A point is let miss a thing smaller than half a cell by a
 * little, as it would be hard to hit otherwise.
 */
export function thingAt(things: readonly SceneThing[], at: MapSpot): SceneThing | null {
  let taken: SceneThing | null = null;
  let least = Infinity;
  for (const thing of things) {
    const slack = Math.max(0, 0.25 - Math.min(thing.width, thing.depth) / 2);
    if (!isOnThing(thing, at, slack)) continue;
    const size = thing.width * thing.depth;
    if (size > least) continue;
    taken = thing;
    least = size;
  }
  return taken;
}

/** The things whose middles lie in a box drawn from one corner to the other, whichever way. */
export function thingsWithin(things: readonly SceneThing[], from: MapSpot, to: MapSpot): SceneThing[] {
  const [left, right] = from.x < to.x ? [from.x, to.x] : [to.x, from.x];
  const [top, bottom] = from.y < to.y ? [from.y, to.y] : [to.y, from.y];
  return things.filter(({ x, y }) => x >= left && x <= right && y >= top && y <= bottom);
}

/** The ids of things with those of all that are moved together with any of them. */
export function withTheirGroups(things: readonly SceneThing[], ids: Iterable<string>): Set<string> {
  const taken = new Set(ids);
  const groups = new Set(things.flatMap(({ id, group }) => (group && taken.has(id) ? [group] : [])));
  if (groups.size > 0) for (const { id, group } of things) if (group && groups.has(group)) taken.add(id);
  return taken;
}

/** The nearest whole step to a number, `off` a step from nought. */
function toStep(value: number, step: number, off: number): number {
  return Math.round((value - off) / step) * step + off;
}

/** The sides of a cell a wall may be on: the way to it, and how a thing is turned to have its back to it. */
const SIDES = [
  { x: 0, y: -1, turn: 0 },
  { x: 1, y: 0, turn: 90 },
  { x: 0, y: 1, turn: 180 },
  { x: -1, y: 0, turn: 270 },
] as const;

/**
 * Where a thing with a back comes to stand in a cell beside a wall: against the nearest wall with its
 * back to it. Null where there is no wall beside the cell, or the cell is itself wall, or on hexes,
 * whose walls run aslant to their cells.
 */
export function againstWall(
  shape: ThingShape,
  at: MapSpot,
  grid: CellGrid,
  isWall: (col: number, row: number) => boolean
): ThingStand | null {
  if (isHexGrid(grid.type)) return null;
  const col = Math.floor(at.x);
  const row = Math.floor(at.y);
  if (isWall(col, row)) return null;
  const inCell = { x: at.x - col - 0.5, y: at.y - row - 0.5 };
  const near = SIDES.filter((side) => isWall(col + side.x, row + side.y)).sort(
    (a, b) => b.x * inCell.x + b.y * inCell.y - (a.x * inCell.x + a.y * inCell.y)
  )[0];
  if (!near) return null;
  const out = 1 - WALL_HALF - WALL_AIR - shape.depth / 2;
  const along = near.x === 0 ? toStep(at.x, STEP, 0) : toStep(at.y, STEP, 0);
  const across = { x: col + 0.5 + near.x * out, y: row + 0.5 + near.y * out };
  return near.x === 0 ? { x: along, y: across.y, turn: near.turn } : { x: across.x, y: along, turn: near.turn };
}

/**
 * Where a thing let go at a point comes to stand: brought to the nearest half cell so that its sides
 * lie along the lines of the grid where they can, on hexes to the middle of the hex, and left right
 * where it is let go for a hand that asks for that.
 */
export function settled(shape: ThingShape, at: MapSpot, grid: CellGrid, free: boolean): ThingStand {
  if (free) return { x: at.x, y: at.y, turn: shape.turn };
  if (isHexGrid(grid.type)) {
    const index = cellIndexAt(grid, at.x * grid.sizePx, at.y * grid.sizePx);
    if (index < 0) return { x: at.x, y: at.y, turn: shape.turn };
    const { col, row } = cellColRow(grid, index);
    const middle = cellCentre({ x: col, y: row }, grid);
    return { x: middle.x / grid.sizePx, y: middle.y / grid.sizePx, turn: shape.turn };
  }
  return { x: toStep(at.x, STEP, 0), y: toStep(at.y, STEP, 0), turn: shape.turn };
}

/** The middle of the box round the middles of things, about which they are turned together. */
export function middleOf(things: readonly SceneThing[]): MapSpot {
  const xs = things.map(({ x }) => x);
  const ys = things.map(({ y }) => y);
  if (things.length < 1) return { x: 0, y: 0 };
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

/**
 * A thing with the way its model is turned within it told as a turn of the thing itself: the same model in the same box,
 * whose front is where the turn says. A generated piece of furniture faces its room by the one, and a hand turns the
 * other, so whatever goes by which way a thing faces asks for it so. One turned by no whole quarter is left as it is.
 */
export function untwisted<T extends ThingShape & Pick<SceneThing, 'look'>>(thing: T): T {
  const within = wholeTurn(Number(thing.look.modelTurn) || 0);
  if (within === 0 || within % 90 !== 0) return thing;
  const [width, depth] = within % 180 === 0 ? [thing.width, thing.depth] : [thing.depth, thing.width];
  return { ...thing, width, depth, turn: wholeTurn(thing.turn + within), look: { ...thing.look, modelTurn: '' } };
}

/** How far a turn goes round, from 0 up to 360 degrees. */
export function wholeTurn(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** Things turned together about a point, each about its own middle as well. */
export function turnedTogether(things: readonly SceneThing[], deg: number, about = middleOf(things)): SceneThing[] {
  return things.map((thing) => {
    const from = turned({ x: thing.x - about.x, y: thing.y - about.y }, deg);
    return { ...thing, x: about.x + from.x, y: about.y + from.y, turn: wholeTurn(thing.turn + deg) };
  });
}

/** How small and how large one side of a thing may be made, in cells. */
const LEAST_SIDE = 0.05;
const MOST_SIDE = 50;

/** Things made larger or smaller by as much, each where it stands, keeping its proportions within what a side may be. */
export function resized(things: readonly SceneThing[], by: number): SceneThing[] {
  return things.map((thing) => {
    const sides = [thing.width, thing.depth, thing.look.height].filter((side) => side > 0);
    if (sides.length < 1) return thing;
    const scale = Math.min(MOST_SIDE / Math.max(...sides), Math.max(LEAST_SIDE / Math.min(...sides), by));
    return {
      ...thing,
      width: thing.width * scale,
      depth: thing.depth * scale,
      look: { ...thing.look, height: thing.look.height * scale },
    };
  });
}

/**
 * Copies of things, each under an id of its own, shifted by so many cells: those that were moved
 * together are moved together as a group of their own, apart from the ones they were copied from.
 */
export function copied(things: readonly SceneThing[], shift: MapSpot, idOf: () => string): SceneThing[] {
  const groups = new Map<string, string>();
  return things.map((thing) => {
    const { group, ...rest } = thing;
    if (group && !groups.has(group)) groups.set(group, idOf());
    return {
      ...rest,
      id: idOf(),
      x: thing.x + shift.x,
      y: thing.y + shift.y,
      ...(group ? { group: groups.get(group)! } : {}),
    };
  });
}

/** The things of a map with some changed, each in the place the one it was had. */
export function withChanged(things: readonly SceneThing[], changed: readonly SceneThing[]): SceneThing[] {
  const byId = new Map(changed.map((thing) => [thing.id, thing]));
  return things.map((thing) => byId.get(thing.id) ?? thing);
}
