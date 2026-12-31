import type { Builder } from '@axe/domain/map-editor/room-making';
import { keptOf, wallsOver, withoutBuilt } from '@axe/domain/map-editor/room-making';
import type { RoomKind, RoomStyle } from '@axe/domain/map-editor/room-styles';
import { besideCell, type BuiltCells, builtOn, type MapRoom, sharedBorder } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import { mayWear, wallDressed } from '@axe/domain/map-editor/thing-look';
import { OPPOSITE_SIDE, type Side, SIDES } from '@axe/domain/tabletop/cell-steps';
import { wayInByShape } from '@axe/domain/tabletop/dungeon/room-front';
import { cellCenterOf, cellColRow, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { wallLookOf } from '@axe/domain/tabletop/wall-look';

/** The fewest cells of wall in a row windows are let into, one left plain at either end of it. */
const LEAST_RUN = 3;

/** The cells of what closes a room off that lie beside its floor, by the side of the room they are on. */
function cellsBySide(room: MapRoom, grid: CellGrid): Map<Side, number[]> {
  const middles = [...room.cells].map((cell) => cellCenterOf(grid, cell));
  const reach = (of: readonly number[]) => ({
    middle: (Math.min(...of) + Math.max(...of)) / 2,
    far: Math.max(...of) - Math.min(...of) + grid.sizePx,
  });
  const [across, down] = [reach(middles.map(({ x }) => x)), reach(middles.map(({ y }) => y))];
  const bySide = new Map<Side, number[]>(SIDES.map((side) => [side, []]));
  for (const cell of room.border) {
    if (!besideCell(grid, cell).some((near) => room.cells.has(near))) continue;
    const { x, y } = cellCenterOf(grid, cell);
    const [dx, dy] = [(x - across.middle) / across.far, (y - down.middle) / down.far];
    const side: Side = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : dy > 0 ? 's' : 'n';
    bySide.get(side)!.push(cell);
  }
  return bySide;
}

/** The side of a room most of its doors and arches are in, or by its shape for one with none. */
function wayInOf(room: MapRoom, bySide: ReadonlyMap<Side, readonly number[]>, built: BuiltCells, grid: CellGrid): Side {
  const ways = SIDES.map((side) => ({
    side,
    count: bySide.get(side)!.filter((cell) => built.get(cell)?.kind !== 'wall').length,
  }));
  const most = ways.reduce((best, way) => (way.count > best.count ? way : best));
  if (most.count > 0) return most.side;
  const spots = [...room.cells].map((cell) => cellColRow(grid, cell));
  const span = (of: readonly number[]) => Math.max(...of) - Math.min(...of) + 1;
  return wayInByShape({ w: span(spots.map(({ col }) => col)), h: span(spots.map(({ row }) => row)) });
}

/**
 * The things of a map with windows let into the wall of a room that looks out: the one across from the side it is come
 * into by, or where another room lies past that, the first that has none behind it. What is no plain wall there stays as
 * it is, as does what is held in place, and a cell of wall is left at either end. The same things where its kind looks
 * nowhere, or there is no such wall.
 */
export function windowsLetIn(
  things: readonly SceneThing[],
  room: MapRoom,
  style: RoomStyle,
  kind: RoomKind,
  builder: Builder
): readonly SceneThing[] {
  if (!style.windowed?.includes(kind.id)) return things;
  const { grid } = builder;
  const built = builtOn(things, grid);
  const bySide = cellsBySide(room, grid);
  const wayIn = wayInOf(room, bySide, built, grid);
  const shared = sharedBorder(room, built, grid);
  const across = OPPOSITE_SIDE[wayIn];
  const sides = [across, ...(['s', 'e', 'w', 'n'] as const).filter((side) => side !== across && side !== wayIn)];
  const isPlain = (cell: number) => {
    const { kind: of, thing } = built.get(cell)!;
    const isBare = of === 'wall' && !thing.pinned && !wallLookOf(thing.look.wallLook);
    return isBare && mayWear(bundledNameOf(thing.look.model), 'window');
  };
  for (const side of sides) {
    const run = bySide.get(side)!;
    if (run.length < LEAST_RUN || run.some((cell) => shared.has(cell))) continue;
    const isAcross = side === 'n' || side === 's';
    const place = (cell: number) => (isAcross ? cellCenterOf(grid, cell).x : cellCenterOf(grid, cell).y);
    const open = new Set(
      [...run]
        .sort((a, b) => place(a) - place(b))
        .slice(1, -1)
        .filter(isPlain)
    );
    if (open.size < 1) return things;
    const byWall = new Map<SceneThing, number[]>();
    for (const cell of open) {
      const { thing } = built.get(cell)!;
      byWall.set(thing, [...(byWall.get(thing) ?? []), cell]);
    }
    const windows = [...byWall].flatMap(([wall, cells]) => {
      const look = { ...wallDressed(wall.look, 'window'), name: builder.nameOf('window') };
      return wallsOver(cells, look, builder).map((part) => ({ ...part, ...keptOf(wall) }));
    });
    return [...withoutBuilt(things, open, builder), ...windows];
  }
  return things;
}
