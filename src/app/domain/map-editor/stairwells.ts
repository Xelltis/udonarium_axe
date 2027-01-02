import { stairsAmong } from '@axe/domain/map-editor/block-stairs';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { climbWayOf, stretchesOf, type TreadStretch } from '@axe/domain/map-editor/step-marks';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { isWithin } from '@axe/domain/tabletop/convex-outline';
import { mergeMaskToRects } from '@axe/domain/tabletop/dungeon/rect-merge';
import { FLIGHT_SHARE, isFlightModel } from '@axe/domain/tabletop/flight-stair';
import { cellCenterOf, type CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import type { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { GROUND_TREADS_PER_CELL } from '@axe/domain/tabletop/ground/ground-treads';
import { SPIRAL_STAIR } from '@axe/domain/tabletop/winding-stair';

/**
 * What is cut out of the floor of a storey for a stair that comes up to it: a convex outline, its corners clockwise on
 * the screen, in cells.
 */
export type Stairwell = readonly MapSpot[];

/**
 * A stair that comes up to a floor: what is cut out of that for it, and where whoever climbs it steps off, which is not
 * told for one of no one way.
 */
interface StairUp {
  readonly well: Stairwell;
  readonly landing: Stairwell | null;
}

/** How far past its head whoever comes up a stair stands on the floor, in cells. */
const STEPPED_OFF = 1.1;
/** How near the floor of a storey the head of a stair has to come to lead up to it, in cells: no further than a step. */
const COMES_WITHIN = 1;
/** How far past whoever stands on the very side of a stair the floor is cut, in cells, for them to stand on the stair. */
const PAST_SIDE = 1e-3;
/** How large a tread is, in cells. */
const TREAD = 1 / GROUND_TREADS_PER_CELL;
/** A stair is taken to run the way it was drawn, one of so many round, where it is no more off than this, in degrees. */
const DRAWN_BY_DEG = 15;
const OFF_DEG = 6;
/** How much smaller a rectangle along another way has to be than the one it is held against for that to be taken instead. */
const SMALLER = 0.98;

/** A rectangle by its middle, the way it runs, and how far it reaches from there along it and aside. */
function rectangleOf(middle: MapSpot, way: MapSpot, half: number, aside: number): Stairwell {
  const [ax, ay, bx, by] = [way.x * half, way.y * half, -way.y * aside, way.x * aside];
  return [
    { x: middle.x - ax - bx, y: middle.y - ay - by },
    { x: middle.x + ax - bx, y: middle.y + ay - by },
    { x: middle.x + ax + bx, y: middle.y + ay + by },
    { x: middle.x - ax + bx, y: middle.y - ay + by },
  ];
}

/** The stair up through a rectangle told along the way it climbs, and the floor past its head, as wide as it is. */
function upThrough(well: Stairwell): StairUp {
  const [foot, head, other, start] = well;
  const long = Math.hypot(head.x - foot.x, head.y - foot.y) || 1;
  const on = ({ x, y }: MapSpot) => ({
    x: x + ((head.x - foot.x) / long) * STEPPED_OFF,
    y: y + ((head.y - foot.y) / long) * STEPPED_OFF,
  });
  return { well: [foot, head, other, start], landing: [head, on(head), on(other), other] };
}

/**
 * The ways a stair may have been drawn to run, by the way its treads climb, which is a little off it where it runs across
 * them aslant: first the one of so many round that it is nearest to, as most are drawn along those.
 */
function waysDrawn({ x, y }: MapSpot): MapSpot[] {
  const climbs = (Math.atan2(y, x) * 180) / Math.PI;
  const drawn = Math.round(climbs / DRAWN_BY_DEG) * DRAWN_BY_DEG;
  const near = Array.from({ length: 2 * OFF_DEG + 1 }, (_, at) => climbs + at - OFF_DEG);
  return [...(Math.abs(drawn - climbs) <= OFF_DEG ? [drawn] : []), ...near].map((deg) => {
    const turn = (deg * Math.PI) / 180;
    return { x: Math.cos(turn), y: Math.sin(turn) };
  });
}

/** Where the middle of a tread lies, in cells. */
function middleOf([a, b]: readonly [number, number]): MapSpot {
  return { x: (a + 0.5) / GROUND_TREADS_PER_CELL, y: (b + 0.5) / GROUND_TREADS_PER_CELL };
}

/** The middle of the cell a tread lies in where that is on the tread, for whoever stands in the cell to stand on it. */
function stoodOnAt([a, b]: readonly [number, number], grid: CellGrid): MapSpot | null {
  const { x, y } = middleOf([a, b]);
  const cell = cellIndexAt(grid, x * grid.sizePx, y * grid.sizePx);
  if (cell < 0) return null;
  const centre = cellCenterOf(grid, cell);
  const [inX, inY] = [centre.x / grid.sizePx, centre.y / grid.sizePx];
  const isOn = Math.floor(inX * GROUND_TREADS_PER_CELL) === a && Math.floor(inY * GROUND_TREADS_PER_CELL) === b;
  return isOn ? { x: inX, y: inY } : null;
}

/**
 * The rectangle a stair of the ground is, the way it runs, or null where its treads make none, as where two of them meet.
 * One that runs across the treads aslant is taken round their middles, for no gap to show beside the teeth of its edge,
 * and as far out as somebody stands on it in the middle of a cell, for no floor to be over them.
 */
function rectangleRound(treads: TreadStretch['stretch'], climbs: MapSpot, grid: CellGrid): Stairwell | null {
  const middles = treads.map(middleOf);
  const areaAlong = (way: MapSpot) => {
    const [[from, to], [near, past]] = [reachAlong(middles, way), reachAlong(middles, across(way))];
    return (to - from) * (past - near);
  };
  const [first, ...others] = waysDrawn(climbs).map((way) => ({ way, area: areaAlong(way) }));
  const { way } = others.reduce((best, one) => (one.area < best.area * SMALLER ? one : best), first);
  const out = Math.abs(way.x * way.y) < 1e-6 ? TREAD / 2 : 0;
  const stoodOn = treads.flatMap((tread) => stoodOnAt(tread, grid) ?? []);
  const reach = (along: MapSpot) => {
    const [[least, most], [from, to]] = [reachAlong(middles, along), reachAlong(stoodOn, along)];
    return [Math.min(least - out, from - PAST_SIDE), Math.max(most + out, to + PAST_SIDE)] as const;
  };
  const [[from, to], [near, past]] = [reach(way), reach(across(way))];
  const [along, aside] = [(from + to) / 2, (near + past) / 2];
  const middle = { x: along * way.x - aside * way.y, y: along * way.y + aside * way.x };
  const rectangle = rectangleOf(middle, way, (to - from) / 2, (past - near) / 2);
  return isFilledBy(rectangle, treads) ? rectangle : null;
}

function across({ x, y }: MapSpot): MapSpot {
  return { x: -y, y: x };
}

/** Where along a way the first and the last of some points lie. */
function reachAlong(points: readonly MapSpot[], way: MapSpot): readonly [number, number] {
  let [least, most] = [Infinity, -Infinity];
  for (const { x, y } of points) {
    const along = x * way.x + y * way.y;
    [least, most] = [Math.min(least, along), Math.max(most, along)];
  }
  return [least, most];
}

/** Whether a rectangle has nothing in it but the treads given, but for the teeth of them along its sides. */
function isFilledBy(rectangle: Stairwell, treads: TreadStretch['stretch']): boolean {
  const [xs, ys] = [rectangle.map(({ x }) => x), rectangle.map(({ y }) => y)];
  const [left, right] = [Math.floor(Math.min(...xs) / TREAD), Math.ceil(Math.max(...xs) / TREAD)];
  const [top, foot] = [Math.floor(Math.min(...ys) / TREAD), Math.ceil(Math.max(...ys) / TREAD)];
  const placeOf = (a: number, b: number) => (b - top) * (right - left + 1) + a - left;
  const held = new Set(treads.map(([a, b]) => placeOf(a, b)));
  for (let b = top; b <= foot; b++) {
    for (let a = left; a <= right; a++) {
      if (!held.has(placeOf(a, b)) && isWithin(rectangle, middleOf([a, b]), TREAD)) return false;
    }
  }
  return true;
}

/** Treads as rows of them, each a rectangle square to the board. */
function rowsOf(treads: TreadStretch['stretch']): Stairwell[] {
  let [left, top, right, foot] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [a, b] of treads) {
    [left, right] = [Math.min(left, a), Math.max(right, a)];
    [top, foot] = [Math.min(top, b), Math.max(foot, b)];
  }
  const [cols, rows] = [right - left + 1, foot - top + 1];
  const mask = new Uint8Array(cols * rows);
  for (const [a, b] of treads) mask[(b - top) * cols + a - left] = 1;
  const at = (tread: number) => tread / GROUND_TREADS_PER_CELL;
  return mergeMaskToRects(mask, cols, rows, Math.max(cols, rows)).map(({ x, y, w, h }) => {
    const middle = { x: at(left + x + w / 2), y: at(top + y + h / 2) };
    return rectangleOf(middle, { x: 1, y: 0 }, at(w / 2), at(h / 2));
  });
}

/**
 * What is cut out of a floor for the stairs and slopes of the ground that come up to it: all along each that comes within
 * a step of it, where whoever climbs it would else strike their head, and under it besides.
 */
export function wellsOverGround(ground: GroundSurface, floorAt: number, grid: CellGrid): Stairwell[] {
  return upOverGround(ground, floorAt, grid).map(({ well }) => well);
}

function upOverGround({ treads }: GroundSurface, floorAt: number, grid: CellGrid): StairUp[] {
  if (!treads) return [];
  return stretchesOf(treads).flatMap(({ first, stretch }) => {
    if (!first.dressed && !first.sloped) return [];
    const highest = stretch.reduce((most, [a, b]) => Math.max(most, treads.heightAt(a, b)!), -Infinity);
    if (Math.abs(highest - floorAt) > COMES_WITHIN) return [];
    const way = climbWayOf(stretch, treads);
    const rectangle = way && rectangleRound(stretch, way, grid);
    return rectangle ? [upThrough(rectangle)] : rowsOf(stretch).map((well) => ({ well, landing: null }));
  });
}

/** How many sides what is cut for it has: few enough for what is left of a cell beside it to be of few pieces. */
const SPIRAL_SIDES = 8;

export { SPIRAL_STAIR };

/** Whether a thing is a stair that winds round a post. */
export function isSpiralStair({ look }: SceneThing): boolean {
  return bundledNameOf(look.model) === SPIRAL_STAIR;
}

/**
 * What is cut out of a floor for a stair that winds up to it: as near round as so many sides come, none of the stair
 * past them. It is stepped off in front of it, where it is come onto.
 */
function roundStair({ x, y, width, depth, turn }: SceneThing): StairUp {
  const half = Math.max(width, depth) / 2;
  const far = half / Math.cos(Math.PI / SPIRAL_SIDES);
  const well = Array.from({ length: SPIRAL_SIDES }, (_, at) => {
    const angle = ((at + 0.5) * 2 * Math.PI) / SPIRAL_SIDES + (turn * Math.PI) / 180;
    return { x: x + Math.cos(angle) * far, y: y + Math.sin(angle) * far };
  });
  const faces = (turn * Math.PI) / 180;
  const front = { x: -Math.sin(faces), y: Math.cos(faces) };
  return { well, landing: upThrough(rectangleOf({ x, y }, front, half, half)).landing };
}

/** Whether a thing is a stair of one straight flight with a handrail over it. */
export function isFlightStair({ look }: SceneThing): boolean {
  return isFlightModel(bundledNameOf(look.model));
}

/**
 * What is cut out of a floor for a stair of one flight up to it: all of the stair, from its foot to where its last
 * tread meets that floor.
 */
function overFlight({ x, y, width, depth, turn, look }: SceneThing): Stairwell {
  const faces = ((turn + Number(look.modelTurn || 0)) * Math.PI) / 180;
  return rectangleOf({ x, y }, { x: Math.sin(faces), y: -Math.cos(faces) }, depth / 2, width / 2 + PAST_SIDE);
}

/**
 * The same for the stairs on the storey under it that come up to it, that floor so many cells over the storey: those
 * built of blocks, those that wind round a post and those of one flight.
 */
export function wellsOverStairs(things: readonly SceneThing[], rise: number): Stairwell[] {
  return upOverStairs(things, rise).map(({ well }) => well);
}

/**
 * What of a floor is to be left clear for the stairs that come up to it, of the ground and of the storey under it: what
 * is cut out for each, and where whoever climbs it steps off.
 */
export function clearForStairs(
  { ground, floorAt, grid }: { readonly ground: GroundSurface; readonly floorAt: number; readonly grid: CellGrid },
  things: readonly SceneThing[],
  rise: number
): Stairwell[] {
  const stairs = [...upOverGround(ground, floorAt, grid), ...upOverStairs(things, rise)];
  return stairs.flatMap(({ well, landing }) => (landing ? [well, landing] : [well]));
}

function upOverStairs(things: readonly SceneThing[], rise: number): StairUp[] {
  const comesUp = ({ lift, look }: SceneThing, share: number) =>
    Math.abs(lift + look.height * share - rise) <= COMES_WITHIN;
  const winding = things.filter((thing) => isSpiralStair(thing) && comesUp(thing, 1));
  const flights = things.filter((thing) => isFlightStair(thing) && comesUp(thing, FLIGHT_SHARE));
  return [
    ...winding.map(roundStair),
    ...flights.map((flight) => upThrough(overFlight(flight))),
    ...wellsOverBlocks(things, rise).map(upThrough),
  ];
}

function wellsOverBlocks(things: readonly SceneThing[], rise: number): Stairwell[] {
  return stairsAmong(things).flatMap(({ steps, mark }) => {
    const [foot, { lift, look }] = [steps[0], steps[steps.length - 1]];
    if (mark.kind !== 'climb' || Math.abs(lift + look.height - rise) > COMES_WITHIN) return [];
    return [rectangleOf(mark, mark.way, mark.length / 2 + PAST_SIDE, foot.depth / 2 + PAST_SIDE)];
  });
}
