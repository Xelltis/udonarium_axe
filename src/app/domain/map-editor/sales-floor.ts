import { cellsOn } from '@axe/domain/map-editor/room-sills';
import type { RoomKind, RoomStyle } from '@axe/domain/map-editor/room-styles';
import { isApart, sidesOf, standOf } from '@axe/domain/map-editor/room-windows';
import { type BuiltCells, builtOn, type MapRoom, sharedBorder, wallLinesIn } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { OPPOSITE_SIDE, type Side, SIDES, TURN_TO_FACE } from '@axe/domain/tabletop/cell-steps';
import type { FurnishingId } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { FURNISHING_MODELS } from '@axe/domain/tabletop/dungeon/furnishing-models';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { wallLookOf } from '@axe/domain/tabletop/wall-look';

/**
 * What stands where on the floor of a shop that is walked round: along the wall across from the street, along the one
 * away from the till, at the windows, in rows over the floor, beside the door, and where one pays, with what is behind that.
 */
export interface SalesFloor {
  readonly back: FurnishingId;
  readonly flank: FurnishingId;
  readonly windows: FurnishingId;
  readonly rows: FurnishingId;
  readonly besideDoor: FurnishingId;
  readonly till: FurnishingId;
  readonly behindTill: FurnishingId;
}

/** How far in from the middle of a wall what stands against it does, in cells. */
const FACE = 0.13;
/** How wide the ways are, in cells: between one row and the next at least and at most, round them all, and before the till. */
const AISLE = 0.7;
const WIDEST_AISLE = 1.05;
const WAY_ROUND = 1;
const BEFORE_TILL = 1.35;
/** How much room there is for whoever stands at the till, and how near the door its counter begins, in cells. */
const AT_TILL = 0.72;
const TILL_FROM = 0.35;
/** How far out from a door, and half how wide, the floor is kept clear, in cells. */
const WAY_LONG = 1;
const WAY_HALF = 0.55;

/** A floor as it is set out: how far along the street from the wall away from the till, and how far in from the street. */
interface Plot {
  readonly wide: number;
  readonly deep: number;
  /** Where along the street its door is. */
  readonly door: number;
  readonly spotAt: (along: number, inward: number) => MapSpot;
  readonly street: Side;
  readonly flank: Side;
}

const isAcross = (side: Side) => side === 'n' || side === 's';

/** The side of a room on the street: the one with the most of its windows that no other room lies past, or of its ways in. */
function streetOf(
  room: MapRoom,
  bySide: ReadonlyMap<Side, readonly number[]>,
  built: BuiltCells,
  grid: CellGrid
): Side {
  const shared = sharedBorder(room, built, grid);
  const weigh = (cell: number) => {
    if (shared.has(cell)) return 0;
    const { kind, thing } = built.get(cell)!;
    return kind !== 'wall' ? 2 : wallLookOf(thing.look.wallLook) === 'window' ? 1 : 0;
  };
  const weights = (['s', 'e', 'w', 'n'] as const).map((side) => ({
    side,
    weight: bySide.get(side)!.reduce((sum, cell) => sum + weigh(cell), 0),
  }));
  return weights.reduce((best, one) => (one.weight > best.weight ? one : best)).side;
}

/** A room read as a floor to sell on; null for one a wall is missing of. */
function plotOf(room: MapRoom, built: BuiltCells, grid: CellGrid): Plot | null {
  const bySide = sidesOf(room, grid);
  if (SIDES.some((side) => bySide.get(side)!.length < 1)) return null;
  const lines = wallLinesIn(built, grid);
  const middleOf = (cell: number) => {
    const { x, y } = lines.middleOf(cell);
    return { x: x / grid.sizePx, y: y / grid.sizePx };
  };
  /** Where the face of the wall on a side lies, of the wall of it that stands furthest in. */
  const faceOf = (side: Side) => {
    const at = bySide.get(side)!.map((cell) => middleOf(cell)[isAcross(side) ? 'y' : 'x']);
    return side === 'n' || side === 'w' ? Math.max(...at) + FACE : Math.min(...at) - FACE;
  };
  const street = streetOf(room, bySide, built, grid);
  const ends: readonly [Side, Side] = isAcross(street) ? ['w', 'e'] : ['n', 's'];
  const [from, to] = ends.map(faceOf);
  const doors = bySide
    .get(street)!
    .filter((cell) => built.get(cell)!.kind !== 'wall')
    .map((cell) => middleOf(cell)[isAcross(street) ? 'x' : 'y']);
  const at = doors[0] ?? from + (to - from) * 0.68;
  const flank = at >= (from + to) / 2 ? ends[0] : ends[1];
  const [origin, step] = flank === ends[0] ? [from, 1] : [to, -1];
  const [front, back] = [faceOf(street), faceOf(OPPOSITE_SIDE[street])];
  const into = Math.sign(back - front);
  return {
    ...{ wide: to - from, deep: Math.abs(back - front), door: (at - origin) * step, street, flank },
    spotAt: (along, inward) => {
      const [a, b] = [origin + along * step, front + inward * into];
      return isAcross(street) ? { x: a, y: b } : { x: b, y: a };
    },
  };
}

/**
 * The floor of a shop that is walked round, set out as such are: what is cold along the wall across from the street, so
 * that one comes past all the rest to it, rows of shelves with ways between them over the middle, what is looked at from the
 * street at the windows, and the till beside the door. What a room has no room for is left out of it.
 */
export function salesFloorLaid(
  things: readonly SceneThing[],
  room: MapRoom,
  style: RoomStyle,
  kind: RoomKind,
  kept: readonly SceneThing[],
  { grid, newId, nameOfPiece }: { grid: CellGrid; newId: () => string; nameOfPiece: (piece: FurnishingId) => string }
): SceneThing[] {
  const floor = style.salesFloors?.[kind.id];
  const built = builtOn(things, grid);
  const plot = floor ? plotOf(room, built, grid) : null;
  if (!floor || !plot) return [];
  const { wide, deep, door, spotAt, street, flank } = plot;
  const till = OPPOSITE_SIDE[flank];
  const made = (piece: FurnishingId) => bundledThing(placeableModelOf(FURNISHING_MODELS[piece]!)!, nameOfPiece(piece));
  const standing = (piece: FurnishingId, along: number, inward: number, looksTo: Side): SceneThing => {
    const thing = made(piece);
    const turn = TURN_TO_FACE[looksTo];
    const look = { ...thing.look, blocksClimb: false };
    return { ...thing, id: newId(), ...spotAt(along, inward), turn, look, fitting: true };
  };
  const lines = wallLinesIn(built, grid);
  const bySide = sidesOf(room, grid);
  const ways = SIDES.flatMap((side) =>
    bySide
      .get(side)!
      .filter((cell) => built.get(cell)!.kind !== 'wall')
      .map((cell) => {
        const { x, y } = lines.middleOf(cell);
        const [a, b] = isAcross(side) ? [WAY_HALF, WAY_LONG] : [WAY_LONG, WAY_HALF];
        return { x: x / grid.sizePx, y: y / grid.sizePx, a, b };
      })
  );
  const taken = [...ways, ...kept.map(standOf)];
  const stood: SceneThing[] = [];
  const isFree = (thing: SceneThing) =>
    taken.every((other) => isApart(standOf(thing), other)) &&
    cellsOn(thing, grid).every((cell) => room.cells.has(cell) || room.border.has(cell));
  const put = (thing: SceneThing): boolean => {
    if (!isFree(thing)) return false;
    taken.push(standOf(thing));
    stood.push(thing);
    return true;
  };
  /** As many of a piece as go along a stretch, side by side from the beginning of it. */
  const alongOf = (piece: FurnishingId, from: number, to: number) => {
    const { width } = made(piece);
    const count = Math.max(0, Math.floor((to - from) / width + 1e-6));
    return Array.from({ length: count }, (_, at) => from + (at + 0.5) * width);
  };
  const inward = OPPOSITE_SIDE[street];

  const [counter, behind] = [made(floor.till), made(floor.behindTill)];
  const counterAt = wide - behind.depth - AT_TILL - counter.depth / 2;
  for (let at = TILL_FROM + counter.width / 2; at + counter.width / 2 <= deep - WAY_ROUND; at += 0.1) {
    if (counterAt - counter.depth / 2 < WAY_ROUND || !put(standing(floor.till, counterAt, at, flank))) continue;
    put(standing(floor.behindTill, wide - behind.depth / 2, at, flank));
    break;
  }
  const cold = made(floor.back);
  for (const at of alongOf(floor.back, 0, wide)) put(standing(floor.back, at, deep - cold.depth / 2, street));
  const beside = made(floor.flank);
  const last = deep - cold.depth - AISLE;
  for (const at of alongOf(floor.flank, 0, last - WAY_ROUND)) {
    put(standing(floor.flank, beside.depth / 2, last - at, till));
  }
  const machine = made(floor.besideDoor);
  put(standing(floor.besideDoor, door - WAY_HALF - 0.05 - machine.width / 2, machine.depth / 2, inward));
  const rack = made(floor.windows);
  const racksTo = door - WAY_HALF - machine.width - 0.15;
  for (const at of alongOf(floor.windows, 0.05, racksTo)) {
    put(standing(floor.windows, racksTo - (at - 0.05), rack.depth / 2, inward));
  }

  const row = made(floor.rows);
  const [left, right] = [beside.depth + WAY_ROUND, counterAt - counter.depth / 2 - BEFORE_TILL];
  const count = Math.floor((right - left + AISLE) / (row.depth + AISLE) + 1e-6);
  const aisle = count > 1 ? Math.min(WIDEST_AISLE, (right - left - count * row.depth) / (count - 1)) : 0;
  const [near, far] = [rack.depth + WAY_ROUND, deep - cold.depth - WAY_ROUND];
  const spots = alongOf(floor.rows, near, far);
  const spare = spots.length > 0 ? (far - near - spots.length * row.width) / 2 : 0;
  for (let at = 0; at < count; at++) {
    for (const spot of spots)
      put(standing(floor.rows, left + row.depth / 2 + at * (row.depth + aisle), spot + spare, till));
  }
  return stood;
}
