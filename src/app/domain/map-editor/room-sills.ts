import type { RoomKind, RoomStyle } from '@axe/domain/map-editor/room-styles';
import { sidesOf } from '@axe/domain/map-editor/room-windows';
import { builtOn, cellsUnderThing, type MapRoom, sharedBorder, wallLinesIn } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { OPPOSITE_SIDE, type Side, SIDE_STEPS, SIDES, TURN_TO_FACE } from '@axe/domain/tabletop/cell-steps';
import type { FurnishingId } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { FURNISHING_MODELS } from '@axe/domain/tabletop/dungeon/furnishing-models';
import { type CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { wallLookOf } from '@axe/domain/tabletop/wall-look';

/** What stands at the windows of a kind of room, one to each or as many as go along them. */
export interface AtWindows {
  readonly piece: FurnishingId;
  /** Whether it looks out, one to a window, as a gun does; or stands with its back to them, as a seat under them does. */
  readonly looksOut: boolean;
}

/**
 * How far in from the middle of the wall the side of a thing toward it lies: at the face of the wall, or for what looks
 * out, right through the opening.
 */
const FACE = 0.11;
const THROUGH = -0.06;

/**
 * The furniture that stands at the windows of a room of a kind that has some there, told by the windows let into its
 * walls: what looks out one to each, and what stands under them along as many as it is wide.
 */
export function standingAtWindows(
  things: readonly SceneThing[],
  room: MapRoom,
  style: RoomStyle,
  kind: RoomKind,
  { grid, newId, nameOfPiece }: { grid: CellGrid; newId: () => string; nameOfPiece: (piece: FurnishingId) => string }
): SceneThing[] {
  const at = style.atWindows?.[kind.id];
  const model = at && placeableModelOf(FURNISHING_MODELS[at.piece] ?? '');
  if (!at || !model) return [];
  const made = bundledThing(model, nameOfPiece(at.piece));
  const built = builtOn(things, grid);
  const shared = sharedBorder(room, built, grid);
  const isOpen = (cell: number) => {
    const { kind: of, thing } = built.get(cell)!;
    return of === 'wall' && !shared.has(cell) && ['window', 'port'].includes(wallLookOf(thing.look.wallLook));
  };
  const lines = wallLinesIn(built, grid);
  const middleOf = (cell: number) => {
    const { x, y } = lines.middleOf(cell);
    return { x: x / grid.sizePx, y: y / grid.sizePx };
  };
  const stand = (side: Side, along: number, wall: number): SceneThing => {
    const { dx, dy } = SIDE_STEPS[OPPOSITE_SIDE[side]];
    const inward = (at.looksOut ? THROUGH : FACE) + made.depth / 2;
    const spot = dx === 0 ? { x: along, y: wall + dy * inward } : { x: wall + dx * inward, y: along };
    const turn = TURN_TO_FACE[at.looksOut ? side : OPPOSITE_SIDE[side]];
    return { ...made, id: newId(), ...spot, turn, look: { ...made.look, blocksClimb: false }, fitting: true };
  };
  const stood: SceneThing[] = [];
  const taken = new Set<number>();
  // One that would stand in the wall of a corner, or where one along another side does, is left out.
  const setDown = (along: readonly SceneThing[]) => {
    const placed = along.filter((thing) =>
      cellsOn(thing, grid).every((cell) => !taken.has(cell) && (room.cells.has(cell) || room.border.has(cell)))
    );
    placed.flatMap((thing) => cellsOn(thing, grid)).forEach((cell) => taken.add(cell));
    stood.push(...placed);
  };
  const bySide = sidesOf(room, grid);
  for (const side of SIDES) {
    const isAcross = side === 'n' || side === 's';
    const open = bySide.get(side)!.filter(isOpen).map(middleOf);
    const spots = open
      .map(({ x, y }) => (isAcross ? { along: x, wall: y } : { along: y, wall: x }))
      .sort((a, b) => a.along - b.along);
    if (at.looksOut) {
      setDown(spots.map(({ along, wall }) => stand(side, along, wall)));
      continue;
    }
    if (spots.length < 1) continue;
    // Along the wall that stands furthest in, for one of hexes that runs in and out.
    const walls = spots.map(({ wall }) => wall);
    const wall = side === 'n' || side === 'w' ? Math.max(...walls) : Math.min(...walls);
    const [from, to] = [spots[0].along - 0.5, spots[spots.length - 1].along + 0.5];
    const count = Math.floor((to - from) / made.width + 1e-6);
    const start = (from + to) / 2 - ((count - 1) * made.width) / 2;
    setDown(Array.from({ length: count }, (_, one) => stand(side, start + one * made.width, wall)));
  }
  return stood;
}

/** The cells a thing stands over any of, told point by point along it, on squares and on hexes. */
export function cellsOn(thing: SceneThing, grid: CellGrid): number[] {
  const isAside = thing.turn % 180 !== 0;
  const [wide, deep] = isAside ? [thing.depth, thing.width] : [thing.width, thing.depth];
  const cells = new Set(cellsUnderThing({ ...thing, width: 1, depth: 1 }, grid));
  for (let x = thing.x - wide / 2 + 0.15; x < thing.x + wide / 2; x += 0.35) {
    for (let y = thing.y - deep / 2 + 0.15; y < thing.y + deep / 2; y += 0.35) {
      cells.add(cellIndexAt(grid, x * grid.sizePx, y * grid.sizePx));
    }
  }
  return [...cells];
}
