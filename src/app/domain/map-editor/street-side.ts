import type { Fitter } from '@axe/domain/map-editor/room-fitting';
import { cellsOn } from '@axe/domain/map-editor/room-sills';
import type { RoomStyle } from '@axe/domain/map-editor/room-styles';
import { isApart, sidesOf, standOf } from '@axe/domain/map-editor/room-windows';
import {
  type BuiltCells,
  builtKindOf,
  builtOn,
  type MapRoom,
  sharedBorder,
  wallLinesIn,
} from '@axe/domain/map-editor/rooms';
import { streetOf } from '@axe/domain/map-editor/sales-floor';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { SIDE_STEPS, TURN_TO_FACE } from '@axe/domain/tabletop/cell-steps';
import type { FurnishingId } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { FURNISHING_MODELS } from '@axe/domain/tabletop/dungeon/furnishing-models';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { isFrontLook, wallLookOf } from '@axe/domain/tabletop/wall-look';

/**
 * What a kind of room that is come into from the street has out on it: awnings over its front, one of those told, what
 * stands before its walls, the most of each, and the porch its door is come to under.
 */
export interface StreetSide {
  readonly awnings?: readonly FurnishingId[];
  readonly porch?: FurnishingId;
  readonly stands: readonly OnStreet[];
}

/**
 * What stands before the walls, and the most of it. What reaches out over the wall it stands before, as a tree rooted on top of
 * that does, tells the ground its foot takes, in cells: that alone is to be clear, and lies under the middle of it.
 */
export interface OnStreet {
  readonly piece: FurnishingId;
  readonly most: number;
  readonly foot?: { readonly wide: number; readonly deep: number };
}

/** How far out from the middle of a wall what hangs on it begins, and what stands before it, clear of a sill, in cells. */
const FACE = 0.1;
const CLEAR = 0.17;
/** How tall the walls are an awning hangs on at the height it is made for, in cells. */
const MADE_FOR = 2;
/** How far from the middle of a door what stands beside it begins, in cells. */
const DOORWAY = 0.55;

/**
 * Whether what closes a room off on a cell of its border is seen from the street to be a way in, a window or the front
 * of a shop.
 */
function isOpenTo(built: BuiltCells, cell: number): boolean {
  const { kind, thing } = built.get(cell)!;
  const look = wallLookOf(thing.look.wallLook);
  return kind !== 'wall' || look === 'window' || isFrontLook(look);
}

/**
 * What a room fitted out as a kind has out of doors, what grows there before a house left to itself among it; null for
 * nothing.
 */
export function streetSideOf({ onStreet, overgrowth = [] }: RoomStyle, kind: string): StreetSide | null {
  const had = onStreet?.[kind];
  if (overgrowth.length < 1) return had ?? null;
  return { ...had, stands: [...(had?.stands ?? []), ...overgrowth] };
}

/**
 * What a room has out on the street, before the side it is come into by: awnings side by
 * side over all of its front, picked as one, and what stands against its walls beside the door, as far as there is room
 * for it on open ground.
 */
export function streetLaid(
  things: readonly SceneThing[],
  room: MapRoom,
  had: StreetSide,
  height: number,
  random: () => number,
  { grid, newId, nameOfPiece }: Pick<Fitter, 'grid' | 'newId' | 'nameOfPiece'>
): SceneThing[] {
  const built = builtOn(things, grid);
  const shared = sharedBorder(room, built, grid);
  const bySide = sidesOf(room, grid);
  const side = streetOf(room, bySide, built, grid);
  const open = bySide.get(side)!.filter((cell) => !shared.has(cell) && isOpenTo(built, cell));
  if (open.length < 1) return [];
  const isAcross = side === 'n' || side === 's';
  const { dx, dy } = SIDE_STEPS[side];
  const lines = wallLinesIn(built, grid);
  const along = (cell: number) => lines.middleOf(cell)[isAcross ? 'x' : 'y'] / grid.sizePx;
  const walls = bySide.get(side)!.map((cell) => lines.middleOf(cell)[isAcross ? 'y' : 'x'] / grid.sizePx);
  const wall = dx + dy > 0 ? Math.max(...walls) : Math.min(...walls);
  const spotAt = (at: number, out: number) =>
    isAcross ? { x: at, y: wall + dy * out } : { x: wall + dx * out, y: at };
  const made = (piece: FurnishingId, at: number, from: number): SceneThing => {
    const thing = bundledThing(placeableModelOf(FURNISHING_MODELS[piece]!)!, nameOfPiece(piece));
    const spot = spotAt(at, from + thing.depth / 2);
    const look = { ...thing.look, blocksClimb: false };
    return { ...thing, id: newId(), ...spot, turn: TURN_TO_FACE[side], look, fitting: true };
  };
  /** Whether a cell is of the wall on the street, of this shop or of the next, which what stands against it reaches into. */
  const isOfWall = (cell: number) => Math.abs(lines.middleOf(cell)[isAcross ? 'y' : 'x'] / grid.sizePx - wall) < 0.5;
  const isOpenGround = (thing: SceneThing) =>
    cellsOn(thing, grid).every((cell) => cell >= 0 && (!built.has(cell) || isOfWall(cell)));

  const awnings: SceneThing[] = [];
  if (had.awnings && had.awnings.length > 0) {
    const piece = had.awnings[Math.floor(random() * had.awnings.length)];
    const places = open.map(along);
    const [from, to] = [Math.min(...places) - 0.5, Math.max(...places) + 0.5];
    const count = Math.max(1, Math.round(to - from));
    const width = (to - from) / count;
    const group = newId();
    for (let one = 0; one < count; one++) {
      const hung = made(piece, from + (one + 0.5) * width, FACE);
      const awning = { ...hung, width, lift: (hung.lift * height) / MADE_FOR, group };
      if (isOpenGround(awning)) awnings.push(awning);
    }
  }

  const porches = had.porch
    ? open.filter((cell) => built.get(cell)!.kind === 'door').map((cell) => made(had.porch!, along(cell), CLEAR - 0.05))
    : [];
  const porch = porches.slice(0, 1).filter(isOpenGround);

  // The ground before the walls, from corner to corner, parted by the ways in.
  const ends = [...room.border].map(along);
  const ways = open
    .filter((cell) => built.get(cell)!.kind !== 'wall')
    .map(along)
    .sort((a, b) => a - b);
  const [first, last] = [Math.min(...ends), Math.max(...ends)];
  const edges = [first, ...ways.flatMap((way) => [way - DOORWAY, way + DOORWAY]), last];
  const stretches = Array.from({ length: edges.length / 2 }, (_, at) => ({
    from: edges[2 * at],
    to: edges[2 * at + 1],
    // Set out from the door on, or from the middle of a side with none.
    isFromEnd: at === 0 && ways.length > 0,
  })).sort((a, b) => b.to - b.from - (a.to - a.from));
  const taken = [...things.filter((thing) => !builtKindOf(thing) && thing.lift < 1), ...porch].map(standOf);
  const stood: SceneThing[] = [];
  for (const { piece, most, foot } of had.stands) {
    let left = most;
    const whole = made(piece, 0, 0);
    const width = foot?.wide ?? whole.width;
    const from = foot ? CLEAR + (foot.deep - whole.depth) / 2 : CLEAR;
    const footOf = (thing: SceneThing) => (foot ? { ...thing, width: foot.wide, depth: foot.deep } : thing);
    for (const stretch of stretches) {
      while (left > 0 && stretch.to - stretch.from >= width) {
        // What is rooted on a wall stands amid it, and the rest from the way in, or the middle of the side, on.
        const at = foot
          ? (stretch.from + stretch.to) / 2
          : stretch.isFromEnd
            ? stretch.to - width / 2
            : stretch.from + width / 2;
        const thing = made(piece, at, from);
        if (foot) stretches.push({ ...stretch, from: at + width / 2, isFromEnd: false });
        if (foot || stretch.isFromEnd) stretch.to = at - width / 2;
        else stretch.from += width;
        const on = footOf(thing);
        if (!isOpenGround(on) || !taken.every((other) => isApart(standOf(on), other))) continue;
        stood.push(thing);
        left--;
      }
    }
  }
  return [...awnings, ...porch, ...stood];
}
