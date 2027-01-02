import { type Builder, doorsAsWallsHave, openedAt } from '@axe/domain/map-editor/room-making';
import type { Openings, RoomStyle } from '@axe/domain/map-editor/room-styles';
import { dressedAs, sidesOf } from '@axe/domain/map-editor/room-windows';
import { type BuiltCells, builtOn, type MapRoom, runsThrough, sharedBorder } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import { mayWear } from '@axe/domain/map-editor/thing-look';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import type { Side } from '@axe/domain/tabletop/cell-steps';
import { cellCenterOf, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { goesOnOver, wallLookOf } from '@axe/domain/tabletop/wall-look';

/**
 * The fewest cells of wall on a side for a front to be let into it, and the fewest for a cell of wall to be left at
 * either end of that.
 */
const LEAST_SIDE = 3;
const LEAST_WITH_ENDS = 5;
/** The most cells one arch is carried over. */
const WIDEST_ARCH = 4;
/** The sides of a room looked at for the one on the street, where it is come into from out of doors on none. */
const STREET_SIDES: readonly Side[] = ['s', 'e', 'w', 'n'];

/**
 * A stretch of wall parted into arches as wide as one another as far as may be, the first of them the wider, a cell of
 * wall between one and the next.
 */
export function archesOver<T>(cells: readonly T[]): T[][] {
  const count = Math.ceil((cells.length + 1) / (WIDEST_ARCH + 1));
  const open = cells.length - (count - 1);
  const arches: T[][] = [];
  for (let at = 0, from = 0; at < count; at++) {
    const wide = Math.floor(open / count) + (at < open % count ? 1 : 0);
    arches.push(cells.slice(from, from + wide));
    from += wide + 1;
  }
  return arches;
}

/**
 * What of a side of a room is made the front of a shop: the cells open over a counter, and the one a door is hung in,
 * where it has none yet.
 */
interface Front {
  readonly stalls: readonly number[];
  readonly door: number | null;
}

/** How what is built on the cells of one side of a room, in their order along it, is read for a front to be let into it. */
interface SideRead {
  readonly isPlain: (cell: number) => boolean;
  readonly isWay: (cell: number) => boolean;
  readonly isDoor: (cell: number) => boolean;
  readonly grid: CellGrid;
}

/**
 * The front of a shop along a side of a room: an arch with the door under one end of it and counters under the rest, and
 * more arches with counters alone where the side is longer. The door is where there is one, or the last cell of those
 * there are, unless the room is come into from the street elsewhere.
 */
function frontAlong(run: readonly number[], hasWay: boolean, { isPlain, isWay, isDoor, grid }: SideRead): Front {
  const inner = run.length >= LEAST_WITH_ENDS ? run.slice(1, -1) : run;
  /** The plain cells that follow one on from another after a cell of the side, up to the end of it or whatever else is built. */
  const plainFrom = (at: number, by: 1 | -1): number[] => {
    const cells: number[] = [];
    for (let next = at + by; inner.includes(run[next]) && isPlain(run[next]); next += by) {
      if (!besideCell(grid, run[next - by]).includes(run[next])) break;
      cells.push(run[next]);
    }
    return cells;
  };
  const way = run.findIndex(isWay);
  if (way < 0 && hasWay) {
    const stretches = run.map((_, at) => plainFrom(at - 1, 1));
    const longest = stretches.reduce((best, one) => (one.length > best.length ? one : best), []);
    return { stalls: archesOver(longest).flat(), door: null };
  }
  const last = run.indexOf(inner[inner.length - 1]);
  const at = way < 0 ? last : way;
  if (way < 0 && !isPlain(run[at])) return { stalls: [], door: null };
  const [one, other] = [plainFrom(at, -1), plainFrom(at, 1)].sort((a, b) => b.length - a.length);
  const isUnder = way < 0 || isDoor(run[at]);
  const beside = isUnder
    ? archesOver([run[at], ...one])
        .flat()
        .slice(1)
    : archesOver(one.slice(1)).flat();
  const stalls = [...beside, ...archesOver(other.slice(1)).flat()];
  return { stalls, door: way < 0 && beside.length > 0 ? run[at] : null };
}

/**
 * How far along a front of glass its door is hung, as a share of it: nearer to one end, for whoever takes the money to
 * stand between the two.
 */
const GLASS_DOOR_AT = 0.68;

/**
 * The front of a shop along a side of a room that is of glass all along, or in every other cell from the door on, with a
 * door in it unless the room is come into from the street already.
 */
function glassAlong(
  run: readonly number[],
  hasWay: boolean,
  { isApart = false, doorAt = GLASS_DOOR_AT }: Openings,
  { isPlain, isWay }: SideRead
): Front {
  const plain = run.filter(isPlain);
  const to = (run.length - 1) * doorAt;
  const off = (cell: number) => Math.abs(run.indexOf(cell) - to);
  const door = hasWay || plain.length < 2 ? null : plain.reduce((best, cell) => (off(cell) < off(best) ? cell : best));
  const from = run.indexOf(door ?? run.find(isWay) ?? plain[0]);
  const isGlass = (cell: number) => !isApart || (run.indexOf(cell) - from) % 2 === 0;
  return { stalls: plain.filter((cell) => cell !== door && isGlass(cell)), door };
}

/** The cells of a side of a room in their order along it. */
function inOrder(cells: readonly number[], side: Side, grid: CellGrid): number[] {
  const place = (cell: number) => cellCenterOf(grid, cell)[side === 'n' || side === 's' ? 'x' : 'y'];
  return [...cells].sort((a, b) => place(a) - place(b));
}

/**
 * The things of a map with the front of a shop let into the wall of a room on the street: the side it is come into by
 * from out of doors, or where it is on none, the first with no other room past it, a door being hung there as well.
 * What is no plain wall there stays as it is, as does what is held in place. The same things for a room that has such a
 * front, or has no side for one.
 */
export function frontLetIn(
  things: readonly SceneThing[],
  room: MapRoom,
  openings: Openings,
  builder: Builder
): readonly SceneThing[] {
  const { look, front = 'arched' } = openings;
  const { grid } = builder;
  const built: BuiltCells = builtOn(things, grid);
  const wornAt = (cell: number) => wallLookOf(built.get(cell)!.thing.look.wallLook);
  const shared = sharedBorder(room, built, grid);
  if ([...room.border].some((cell) => goesOnOver(look, wornAt(cell)) && !shared.has(cell))) return things;
  const read: SideRead = {
    grid,
    isPlain: (cell) => {
      const { kind, thing } = built.get(cell)!;
      return kind === 'wall' && !thing.pinned && wornAt(cell) === '' && mayWear(bundledNameOf(thing.look.model), look);
    },
    isWay: (cell) => built.get(cell)!.kind !== 'wall' && !shared.has(cell),
    isDoor: (cell) => built.get(cell)!.kind === 'door',
  };
  const hasWay = [...room.border].some(read.isWay);
  const bySide = sidesOf(room, grid);
  const isOnSide = (cell: number) => runsThrough(built, grid, cell);
  const sides = STREET_SIDES.map((side) => inOrder(bySide.get(side)!, side, grid).filter(isOnSide))
    .filter((run) => run.length >= LEAST_SIDE && !run.some((cell) => shared.has(cell)))
    .sort((a, b) => b.filter(read.isWay).length - a.filter(read.isWay).length);
  for (const run of sides) {
    const { stalls, door } =
      front === 'glazed' ? glassAlong(run, hasWay, openings, read) : frontAlong(run, hasWay, read);
    if (stalls.length < 1) continue;
    const opened = dressedAs(things, stalls, look, builder);
    return door === null
      ? doorsAsWallsHave(opened, new Set(run), builder)
      : openedAt(opened, door, 'door', besideCell(grid, door), builder);
  }
  return things;
}

/** The things of a map with what a kind of room of a style has for its front let into it; the same where it has none. */
export function frontOfKind(
  things: readonly SceneThing[],
  room: MapRoom,
  style: RoomStyle,
  kind: string,
  builder: Builder
): readonly SceneThing[] {
  const openings = style.openings?.[kind];
  return openings?.front ? frontLetIn(things, room, openings, builder) : things;
}
