import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { cellCenterOf, type CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import type { GroundChunkData } from '@axe/domain/tabletop/ground/ground-chunk-data';
import type { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { GROUND_TREADS_PER_CELL, type GroundFace, type GroundTread } from '@axe/domain/tabletop/ground/ground-treads';
import { layTreads, type TreadPlace } from '@axe/domain/tabletop/ground/tread-laying';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';

/**
 * What the ground of a map is shaped into in steps: raised, dug, climbed by stairs or by a slope, crossed by a bridge,
 * or as it was before.
 */
export const GROUND_SHAPES = ['terrace', 'pit', 'stairs', 'ramp', 'bridge', 'clear'] as const;
export type GroundShape = (typeof GROUND_SHAPES)[number];

/** How high each step of a stair is, about, in cells: as much as a foot is lifted, for a piece of a cell. */
const RISER_CELLS = 0.2;
/** Ground less far apart than this, in cells, is of one height to whoever draws a stair between. */
const LEVEL_WITHIN = 0.1;

const STEP = 1 / GROUND_TREADS_PER_CELL;

/** The middle of a tread, in cells. */
function middleOf([a, b]: TreadPlace): MapSpot {
  return { x: (a + 0.5) * STEP, y: (b + 0.5) * STEP };
}

function cellOf(grid: CellGrid, { x, y }: MapSpot): number {
  return cellIndexAt(grid, x * grid.sizePx, y * grid.sizePx);
}

/** The treads whose middles lie in a box of the board, given its corners in cells. */
function* treadsWithin(from: MapSpot, to: MapSpot): Generator<TreadPlace> {
  const first = (at: number) => Math.max(0, Math.floor(at * GROUND_TREADS_PER_CELL));
  const last = (at: number) => Math.ceil(at * GROUND_TREADS_PER_CELL);
  for (let b = first(from.y); b < last(to.y); b++) for (let a = first(from.x); a < last(to.x); a++) yield [a, b];
}

/** The treads that lie in the cells given of a board, each in the cell its middle lies in. */
export function treadsOfCells(cells: ReadonlySet<number>, grid: CellGrid): TreadPlace[] {
  const found: TreadPlace[] = [];
  for (const cell of cells) {
    const { x, y } = cellCenterOf(grid, cell);
    const middle = { x: x / grid.sizePx, y: y / grid.sizePx };
    // No corner of a cell of either kind lies further from its middle than this.
    const around = treadsWithin({ x: middle.x - 0.75, y: middle.y - 0.75 }, { x: middle.x + 0.75, y: middle.y + 0.75 });
    for (const place of around) if (cellOf(grid, middleOf(place)) === cell) found.push(place);
  }
  return found;
}

/** The treads of a board within reach of a way a hand went, from point to point. */
export function treadsAlong(way: readonly MapSpot[], radius: number, grid: CellGrid): TreadPlace[] {
  const found = new Map<string, TreadPlace>();
  way.forEach((to, at) => {
    const from = way[Math.max(0, at - 1)];
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const far = dx * dx + dy * dy;
    const box = {
      from: { x: Math.min(from.x, to.x) - radius, y: Math.min(from.y, to.y) - radius },
      to: { x: Math.max(from.x, to.x) + radius, y: Math.max(from.y, to.y) + radius },
    };
    for (const place of treadsWithin(box.from, box.to)) {
      const middle = middleOf(place);
      const t = far > 0 ? Math.min(1, Math.max(0, ((middle.x - from.x) * dx + (middle.y - from.y) * dy) / far)) : 0;
      if (Math.hypot(middle.x - from.x - dx * t, middle.y - from.y - dy * t) > radius) continue;
      if (cellOf(grid, middle) >= 0) found.set(place.join(), place);
    }
  });
  return [...found.values()];
}

/**
 * The chunks that change where ground is brought to one height, made anew: raised to it where it is lower, or dug to it
 * where it is higher, and left as it is where it is past it already.
 */
export function levelledTo(
  chunks: readonly GroundChunkData[],
  ground: GroundSurface,
  places: readonly TreadPlace[],
  { height, face, digs }: { readonly height: number; readonly face: GroundFace; readonly digs: boolean }
): GroundChunkData[] {
  const isShort = (place: TreadPlace) => {
    const { x, y } = middleOf(place);
    const now = ground.heightAt(x, y);
    return digs ? now > height : now < height;
  };
  return layTreads(chunks, places.filter(isShort), () => ({ height, face, dressed: false }));
}

/** The chunks that change where levelled ground is let go of, and stands as it is shaped otherwise. */
export function unlevelled(chunks: readonly GroundChunkData[], places: readonly TreadPlace[]): GroundChunkData[] {
  return layTreads(chunks, places, () => null);
}

/** A stair or a slope as it is drawn out: from its foot, which way and how far it goes, how wide, and between which heights. */
export interface Flight {
  readonly foot: MapSpot;
  /** The way it climbs, of unit length. */
  readonly way: MapSpot;
  readonly length: number;
  readonly width: number;
  readonly low: number;
  readonly high: number;
}

/** What a flight is drawn out by, besides the points it is drawn between. */
export interface FlightLook {
  /** How wide, in cells. */
  readonly width: number;
  /** How far it climbs where it leads to nothing higher, in cells. */
  readonly rise: number;
  /**
   * How high over the board it climbs instead where it leads to nothing higher, in cells, as to the floor of a storey
   * over it.
   */
  readonly upTo?: number;
  /** Whether it runs as it is drawn, whichever way that is, rather than along the cells. */
  readonly free: boolean;
}

/**
 * The flight drawn from one point of the ground to another: along the cells unless asked otherwise, from the lower of
 * the two to the higher whichever way it was drawn, as far as the foot of what it climbs, and up to the height of that.
 * One that leads to nothing higher climbs as far as it is told and stands by itself. Null where there is no room for one.
 */
export function flightBetween(
  ground: GroundSurface,
  grid: CellGrid,
  from: MapSpot,
  to: MapSpot,
  { width, rise, upTo = -Infinity, free }: FlightLook
): Flight | null {
  const line = lineBetween(grid, from, to, { width, free });
  if (!line) return null;
  const at = (spot: MapSpot, way: MapSpot, far: number) => ({ x: spot.x + way.x * far, y: spot.y + way.y * far });
  const inset = Math.min(0.5, line.length / 2);
  const near = ground.heightAt(...pairOf(at(line.foot, line.way, inset)));
  const beyond = ground.heightAt(...pairOf(at(line.foot, line.way, line.length - inset)));
  const falls = beyond < near - LEVEL_WITHIN;
  const foot = falls ? at(line.foot, line.way, line.length) : line.foot;
  const way = falls ? { x: 0 - line.way.x, y: 0 - line.way.y } : line.way;
  const [low, reached] = falls ? [beyond, near] : [near, beyond];
  const leads = reached > low + LEVEL_WITHIN;
  const high = leads ? reached : upTo > low + LEVEL_WITHIN ? upTo : low + rise;
  let length = line.length;
  if (leads) {
    for (let far = STEP / 2; far < line.length; far += STEP) {
      if (ground.heightAt(...pairOf(at(foot, way, far))) < high - 0.02) continue;
      length = far - STEP / 2;
      break;
    }
  }
  return length < STEP ? null : { foot, way, length, width, low, high };
}

function pairOf({ x, y }: MapSpot): [number, number] {
  return [x, y];
}

type Line = Pick<Flight, 'foot' | 'way' | 'length'>;

/**
 * The line something is drawn along from one point to another: along the cells of the board, or free just as drawn;
 * null for none.
 */
export function lineBetween(
  grid: CellGrid,
  from: MapSpot,
  to: MapSpot,
  { width, free }: Pick<FlightLook, 'width' | 'free'>
): Line | null {
  if (free) return freeLine(from, to);
  return isHexGrid(grid.type) ? hexLine(from, to) : squareLine(from, to, width);
}

function freeLine(from: MapSpot, to: MapSpot): Line | null {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length < STEP) return null;
  return { foot: from, way: { x: (to.x - from.x) / length, y: (to.y - from.y) / length }, length };
}

/** A line along the rows or the columns, from the far side of the cell it is begun in to that of the cell it is ended in. */
function squareLine(from: MapSpot, to: MapSpot, width: number): Line {
  const isAcross = Math.abs(to.x - from.x) >= Math.abs(to.y - from.y);
  const [begin, end] = isAcross ? [from.x, to.x] : [from.y, to.y];
  const sign = end >= begin ? 1 : -1;
  const start = sign > 0 ? Math.floor(begin) : Math.floor(begin) + 1;
  const stop = sign > 0 ? Math.floor(end) + 1 : Math.floor(end);
  const beside = isAcross ? from.y : from.x;
  // A flight an odd number of cells wide runs down the middle of one, and one of an even number between two.
  const middle = Math.round(width) % 2 === 1 ? Math.floor(beside) + 0.5 : Math.round(beside);
  return {
    foot: isAcross ? { x: start, y: middle } : { x: middle, y: start },
    way: isAcross ? { x: sign, y: 0 } : { x: 0, y: sign },
    length: Math.abs(stop - start),
  };
}

/** A line across a board of hexes, along one of the ways its cells lie from one another, as long as so many half cells. */
function hexLine(from: MapSpot, to: MapSpot): Line | null {
  const line = freeLine(from, to);
  if (!line) return null;
  const turn = Math.round(Math.atan2(line.way.y, line.way.x) / (Math.PI / 6)) * (Math.PI / 6);
  const length = Math.max(1, Math.round(line.length * 2)) / 2;
  return { ...line, way: { x: Math.cos(turn), y: Math.sin(turn) }, length };
}

/** Where a point lies along a flight from its foot and to the side of its middle, in cells. */
function alongOf({ foot, way }: Flight, { x, y }: MapSpot): { readonly far: number; readonly aside: number } {
  const [dx, dy] = [x - foot.x, y - foot.y];
  return { far: dx * way.x + dy * way.y, aside: Math.abs(dx * way.y - dy * way.x) };
}

/** The treads a flight lies over. */
function treadsUnder(flight: Flight, grid: CellGrid): TreadPlace[] {
  const { foot, way, length, width } = flight;
  const reach = length + width;
  const middle = { x: foot.x + (way.x * length) / 2, y: foot.y + (way.y * length) / 2 };
  const box = [
    { x: middle.x - reach, y: middle.y - reach },
    { x: middle.x + reach, y: middle.y + reach },
  ];
  return [...treadsWithin(box[0], box[1])].filter((place) => {
    const { far, aside } = alongOf(flight, middleOf(place));
    return far > 0 && far < length && aside < width / 2 && cellOf(grid, middleOf(place)) >= 0;
  });
}

/** What a slope is paved with where it is built of it; one of rock, earth or ice wears the ground it is made in. */
export const BUILT_FACES: ReadonlySet<GroundFace> = new Set([
  'masonry',
  'rampart',
  'timber',
  'concrete',
  'plating',
  'mossy',
]);

/** The chunks that change where ground lower than a flight is brought up to it, each tread as high as it is told to be. */
function flightLaid(
  chunks: readonly GroundChunkData[],
  ground: GroundSurface,
  grid: CellGrid,
  flight: Flight,
  treadAt: (far: number) => GroundTread
): GroundChunkData[] {
  const farOf = (place: TreadPlace) => alongOf(flight, middleOf(place)).far;
  const places = treadsUnder(flight, grid).filter((place) => {
    const { x, y } = middleOf(place);
    return ground.heightAt(x, y) < treadAt(farOf(place)).height;
  });
  return layTreads(chunks, places, (a, b) => treadAt(farOf([a, b])));
}

/**
 * The chunks that change where a stair is cut into the ground, each of its steps as high as a foot is lifted, where
 * there is room.
 */
export function stairsLaid(
  chunks: readonly GroundChunkData[],
  ground: GroundSurface,
  grid: CellGrid,
  flight: Flight,
  face: GroundFace
): GroundChunkData[] {
  const { length, low, high } = flight;
  const treads = Math.max(1, Math.round(length * GROUND_TREADS_PER_CELL));
  const risers = Math.min(treads + 1, Math.max(2, Math.round((high - low) / RISER_CELLS)));
  return flightLaid(chunks, ground, grid, flight, (far) => {
    const at = Math.min(treads - 1, Math.floor(far * GROUND_TREADS_PER_CELL + 1e-6));
    const height = low + ((high - low) * (Math.floor((at * (risers - 1)) / treads) + 1)) / risers;
    return { height, face, dressed: true };
  });
}

/**
 * The chunks that change where the ground is brought to a slope from the foot of a flight to its head, for a piece to go
 * up it without a step, with a sheer drop on either side of it. One built of something wears that, and one of rock or
 * of earth the ground it is made in.
 */
export function rampLaid(
  chunks: readonly GroundChunkData[],
  ground: GroundSurface,
  grid: CellGrid,
  flight: Flight,
  face: GroundFace
): GroundChunkData[] {
  const { length, low, high } = flight;
  return flightLaid(chunks, ground, grid, flight, (far) => ({
    height: low + ((high - low) * far) / length,
    ...{ face, dressed: BUILT_FACES.has(face), sloped: true },
  }));
}
