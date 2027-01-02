import type { Builder } from '@axe/domain/map-editor/room-making';
import { isOuterWall, keptOf, thingsInRoom, wallsOver, withoutBuilt } from '@axe/domain/map-editor/room-making';
import { type Openings, type RoomKind, type RoomStyle, styleOfWall } from '@axe/domain/map-editor/room-styles';
import { type BuiltCells, builtOn, type MapRoom, sharedBorder } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import { wholeTurn } from '@axe/domain/map-editor/thing-hands';
import { mayWear, wallDressed } from '@axe/domain/map-editor/thing-look';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import { OPPOSITE_SIDE, type Side, SIDES, TURN_TO_FACE } from '@axe/domain/tabletop/cell-steps';
import { wayInByShape } from '@axe/domain/tabletop/dungeon/room-front';
import { cellCenterOf, cellColRow, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { type WallLook, wallLookOf } from '@axe/domain/tabletop/wall-look';

/** The fewest cells of wall in a row windows are let into, one left plain at either end of it. */
const LEAST_RUN = 3;
/** One window to how many cells of wall, where they are spaced out along it. */
const SPACED = 3;

/** The cells of what closes a room off that lie beside its floor, by the side of the room they are on. */
export function sidesOf(room: MapRoom, grid: CellGrid): Map<Side, number[]> {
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

/** The side of a room that looks out on a garden, by most of its cells; null for a room beside none. */
function gardenSideOf(
  bySide: ReadonlyMap<Side, readonly number[]>,
  shared: ReadonlySet<number>,
  { grid, isGarden }: Builder
): Side | null {
  if (!isGarden) return null;
  const looks = (cell: number) => besideCell(grid, cell).some((near) => near >= 0 && isGarden(near));
  const onto = SIDES.map((side) => ({ side, run: bySide.get(side)! }))
    .filter(({ run }) => run.length >= LEAST_RUN && !run.some((cell) => shared.has(cell)))
    .map(({ side, run }) => ({ side, count: run.filter(looks).length, half: run.length / 2 }))
    .filter(({ count, half }) => count > half);
  return onto.length > 0 ? onto.reduce((best, one) => (one.count > best.count ? one : best)).side : null;
}

/**
 * Windows, or whatever else, let into as much of a run of wall as is plain, a cell of wall left at either end; the same
 * things where none of it is.
 */
function windowsAlong(
  things: readonly SceneThing[],
  run: readonly number[],
  isAcross: boolean,
  builder: Builder,
  { look, isApart = false, isAllRound = false }: Openings = { look: 'window' }
) {
  const { grid } = builder;
  const built = builtOn(things, grid);
  const isPlain = (cell: number) => {
    const { kind: of, thing } = built.get(cell)!;
    const isBare = of === 'wall' && !thing.pinned && !wallLookOf(thing.look.wallLook);
    return isBare && mayWear(bundledNameOf(thing.look.model), look);
  };
  const place = (cell: number) => (isAcross ? cellCenterOf(grid, cell).x : cellCenterOf(grid, cell).y);
  const inner = [...run].sort((a, b) => place(a) - place(b)).slice(1, -1);
  // Spaced out, they stand about the middle of the wall, as many to one side of it as to the other.
  const from = Math.floor(((inner.length - 1) % SPACED) / 2);
  const isLetIn = (at: number) => (isAllRound ? at % SPACED === from : !isApart || at % 2 === 0);
  const open = inner.filter((cell, at) => isPlain(cell) && isLetIn(at));
  return dressedAs(things, open, look, builder);
}

/**
 * The things of a map with some cells of its walls dressed another way, each cut out of the wall it is of; the same
 * things for no cells.
 */
export function dressedAs(
  things: readonly SceneThing[],
  cells: readonly number[],
  dress: WallLook | '',
  builder: Builder
): readonly SceneThing[] {
  if (cells.length < 1) return things;
  const built = builtOn(things, builder.grid);
  const byWall = new Map<SceneThing, number[]>();
  for (const cell of cells) {
    const { thing } = built.get(cell)!;
    byWall.set(thing, [...(byWall.get(thing) ?? []), cell]);
  }
  const dressed = [...byWall].flatMap(([wall, of]) => {
    const look = { ...wallDressed(wall.look, dress), name: builder.nameOf(dress || 'wall') };
    return wallsOver(of, look, builder).map((part) => ({ ...part, ...keptOf(wall) }));
  });
  return [...withoutBuilt(things, new Set(cells), builder), ...dressed];
}

/**
 * The things of a map with windows let into the wall of a room that looks out: the one onto a garden beside it, or the
 * one across from the side it is come into by, or where another room lies past that, the first that has none behind it; or
 * into every one that has none, for a kind whose windows go all round it.
 * What is no plain wall there stays as it is, as does what is held in place, and a cell of wall is left at either end.
 * The same things where its kind looks nowhere, or there is no such wall.
 */
export function windowsLetIn(
  things: readonly SceneThing[],
  room: MapRoom,
  style: RoomStyle,
  kind: RoomKind,
  builder: Builder
): readonly SceneThing[] {
  if (!style.windowed?.includes(kind.id) || style.openings?.[kind.id]?.front) return things;
  const { grid } = builder;
  const built = builtOn(things, grid);
  const bySide = sidesOf(room, grid);
  const shared = sharedBorder(room, built, grid);
  const onto = gardenSideOf(bySide, shared, builder);
  if (onto) return windowsOnto(things, room, bySide, onto, shared, builder);
  const wayIn = wayInOf(room, bySide, built, grid);
  const across = OPPOSITE_SIDE[wayIn];
  const sides = [across, ...(['s', 'e', 'w', 'n'] as const).filter((side) => side !== across && side !== wayIn)];
  const isOut = (side: Side) => {
    const run = bySide.get(side)!;
    return run.length >= LEAST_RUN && !run.some((cell) => shared.has(cell));
  };
  const openings = style.openings?.[kind.id];
  const letInto = (held: readonly SceneThing[], side: Side) =>
    windowsAlong(held, bySide.get(side)!, side === 'n' || side === 's', builder, openings);
  if (openings?.isAllRound) return SIDES.filter(isOut).reduce(letInto, things);
  if (!openings?.isAlongBoth) {
    const open = sides.find(isOut);
    return open ? letInto(things, open) : things;
  }
  // The longer two of its sides, of those no other room lies past.
  const long = (pair: readonly Side[]) => pair.filter(isOut).reduce((sum, side) => sum + bySide.get(side)!.length, 0);
  const pairs = [['n', 's'] as const, ['e', 'w'] as const].sort((a, b) => long(b) - long(a));
  return pairs[0].filter(isOut).reduce(letInto, things);
}

/**
 * The things of a map with the windows that looked out of doors as it `was`, and that another room has come to lie past
 * since, made wall again. Those held in place stay, and so do those of a house whose walls slide, in the cells told to
 * be what `slides` between two of its rooms.
 */
export function windowsClosedUp(
  things: readonly SceneThing[],
  was: readonly SceneThing[],
  slides: ReadonlyMap<number, unknown>,
  builder: Builder
): readonly SceneThing[] {
  const { grid } = builder;
  const windowsOf = (of: BuiltCells) =>
    [...of].filter(([cell, { kind, thing }]) => {
      if (kind !== 'wall' || thing.pinned || wallLookOf(thing.look.wallLook) !== 'window') return false;
      return !(slides.has(cell) && mayWear(bundledNameOf(thing.look.model), 'panel'));
    });
  const built = builtOn(things, grid);
  const closed = windowsOf(built).filter(([cell]) => !isOuterWall(built, cell, grid));
  if (closed.length < 1) return things;
  const before = builtOn(was, grid);
  const turned = closed.map(([cell]) => cell).filter((cell) => before.has(cell) && isOuterWall(before, cell, grid));
  return dressedAs(things, turned, '', builder);
}

/** The style of the wall on a cell; null for a door, or a wall of none. */
function styleAt(built: BuiltCells, cell: number): RoomStyle | null {
  const { kind, thing } = built.get(cell)!;
  return kind === 'wall' ? styleOfWall(bundledNameOf(thing.look.model)) : null;
}

/** The windows of a room along one of its sides, those it had out of doors on any other made wall again. */
function windowsOnto(
  things: readonly SceneThing[],
  room: MapRoom,
  bySide: ReadonlyMap<Side, readonly number[]>,
  onto: Side,
  shared: ReadonlySet<number>,
  builder: Builder
): readonly SceneThing[] {
  const run = bySide.get(onto)!;
  const built = builtOn(things, builder.grid);
  const elsewhere = [...room.border].filter((cell) => {
    if (run.includes(cell) || shared.has(cell)) return false;
    const { kind, thing } = built.get(cell)!;
    return kind === 'wall' && !thing.pinned && wallLookOf(thing.look.wallLook) === 'window';
  });
  const bared = dressedAs(things, elsewhere, '', builder);
  const openings = run.flatMap((cell) => styleAt(built, cell)?.ontoGarden ?? [])[0];
  const opened = windowsAlong(bared, run, onto === 'n' || onto === 's', builder, openings);
  return outOfTheWay(opened, room, bySide, onto, builder.grid);
}

/**
 * The least a piece of furniture stands for it to be in the way of what is looked out by, and the most a lamp is wide
 * that is put aside for one, in cells.
 */
const IN_THE_WAY_FROM = 0.6;
const PUT_ASIDE = 0.5;

/** The stretch of floor a thing stands on, its middle and half of how far it reaches across and down. */
export function standOf({ x, y, width, depth, turn }: Pick<SceneThing, 'x' | 'y' | 'width' | 'depth' | 'turn'>) {
  const isAside = wholeTurn(turn) % 180 !== 0;
  return { x, y, a: (isAside ? depth : width) / 2, b: (isAside ? width : depth) / 2 };
}

/** Whether two things stand clear of one another, by the floor each stands on. */
export function isApart(one: ReturnType<typeof standOf>, other: ReturnType<typeof standOf>): boolean {
  const near = 1e-3;
  return Math.abs(one.x - other.x) > one.a + other.a - near || Math.abs(one.y - other.y) > one.b + other.b - near;
}

/**
 * The things of a map with the tall furniture a room was fitted out with that stands with its back to one of its sides
 * put against a plain stretch of another of its walls, the one across first, where there is room for it; a lamp in its
 * way there takes the place it had. What was put there by hand stays, as does what there is no other place for.
 */
function outOfTheWay(
  things: readonly SceneThing[],
  room: MapRoom,
  bySide: ReadonlyMap<Side, readonly number[]>,
  side: Side,
  grid: CellGrid
): readonly SceneThing[] {
  const middleOf = (cell: number) => {
    const { x, y } = cellCenterOf(grid, cell);
    return { x: x / grid.sizePx, y: y / grid.sizePx };
  };
  const middles = [...room.cells].map(middleOf);
  const [xs, ys] = [middles.map(({ x }) => x), middles.map(({ y }) => y)];
  const wall = {
    ...{ w: Math.min(...xs) - 0.5, e: Math.max(...xs) + 0.5 },
    ...{ n: Math.min(...ys) - 0.5, s: Math.max(...ys) + 0.5 },
  };
  const isAcross = (one: Side) => one === 'n' || one === 's';
  const insetOf = ({ x, y }: SceneThing) => Math.abs((isAcross(side) ? y : x) - wall[side]);
  const built = builtOn(things, grid);
  const plainAlong = new Map(
    SIDES.map((one) => {
      const cells = bySide.get(one)!.map((cell) => {
        const { kind, thing } = built.get(cell)!;
        const { x, y } = middleOf(cell);
        return { along: isAcross(one) ? x : y, isPlain: kind === 'wall' && !wallLookOf(thing.look.wallLook) };
      });
      return [one, cells];
    })
  );
  const deep = isAcross(side) ? wall.s - wall.n : wall.e - wall.w;
  const isInTheWay = (thing: SceneThing) =>
    thing.fitting === true &&
    !thing.pinned &&
    thing.look.height >= IN_THE_WAY_FROM &&
    insetOf(thing) < deep / 2 &&
    wholeTurn(thing.turn) === TURN_TO_FACE[OPPOSITE_SIDE[side]];
  /** Where a thing would stand against a side, the nearest to where it stood along the wall first. */
  const placesOf = (thing: SceneThing, one: Side): SceneThing[] => {
    const [from, to] = isAcross(one) ? [wall.w, wall.e] : [wall.n, wall.s];
    const [half, inset] = [thing.width / 2, insetOf(thing)];
    const was = isAcross(one) === isAcross(side) ? (isAcross(side) ? thing.x : thing.y) : (from + to) / 2;
    const count = Math.max(0, Math.floor((to - from - 2 * half) / 0.5 + 1e-6) + 1);
    return Array.from({ length: count }, (_, at) => from + half + at * 0.5)
      .filter((along) => {
        const behind = plainAlong.get(one)!.filter((cell) => Math.abs(cell.along - along) < half);
        return behind.length > 0 && behind.every(({ isPlain }) => isPlain);
      })
      .sort((a, b) => Math.abs(a - was) - Math.abs(b - was))
      .map((along) => {
        const off = one === 'n' || one === 'w' ? wall[one] + inset : wall[one] - inset;
        const at = isAcross(one) ? { x: along, y: off } : { x: off, y: along };
        return { ...thing, ...at, turn: TURN_TO_FACE[OPPOSITE_SIDE[one]] };
      });
  };
  const ways = [OPPOSITE_SIDE[side], ...SIDES.filter((one) => isAcross(one) !== isAcross(side))];
  const inside = new Map(thingsInRoom(things, room, grid).map((thing) => [thing, thing]));
  for (const thing of [...inside.keys()].filter(isInTheWay)) {
    const others = [...inside].filter(([one]) => one !== thing);
    const isLamp = ([one, { width, depth }]: [SceneThing, SceneThing]) =>
      one.fitting === true && !one.pinned && Math.max(width, depth) < PUT_ASIDE;
    const solid = others.filter((one) => !isLamp(one)).map(([, now]) => standOf(now));
    const place = ways
      .flatMap((one) => placesOf(thing, one))
      .find((at) => solid.every((other) => isApart(standOf(at), other)));
    if (!place) continue;
    inside.set(thing, place);
    for (const [lamp, now] of others.filter(isLamp)) {
      if (!isApart(standOf(place), standOf(now))) inside.set(lamp, { ...now, x: thing.x, y: thing.y });
    }
  }
  return things.map((thing) => inside.get(thing) ?? thing);
}

/**
 * The things of a map with the windows of a room that looks out turned to the garden laid beside it, or as they are for
 * a room with none, or beside none, or looking out on it already.
 */
export function windowsTurnedToGarden(
  things: readonly SceneThing[],
  room: MapRoom,
  builder: Builder
): readonly SceneThing[] {
  const built = builtOn(things, builder.grid);
  const isWindow = (cell: number) => wallLookOf(built.get(cell)!.thing.look.wallLook) === 'window';
  const shared = sharedBorder(room, built, builder.grid);
  if (![...room.border].some((cell) => isWindow(cell) && !shared.has(cell))) return things;
  const bySide = sidesOf(room, builder.grid);
  const onto = gardenSideOf(bySide, shared, builder);
  if (!onto || bySide.get(onto)!.some(isWindow)) return things;
  return windowsOnto(things, room, bySide, onto, shared, builder);
}
