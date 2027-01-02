import { doorMirroredTo, doorThickOf, doorTurnedRound } from '@axe/domain/map-editor/doors';
import { isStepsTo } from '@axe/domain/map-editor/doorsteps';
import { type GroundedScene, raisedCellsOf } from '@axe/domain/map-editor/raised-floor';
import type { Builder } from '@axe/domain/map-editor/room-making';
import { type WallsStanding, wallsStanding } from '@axe/domain/map-editor/room-rise';
import { cellsOn } from '@axe/domain/map-editor/room-sills';
import { styleOfWall } from '@axe/domain/map-editor/room-styles';
import { isApart, standOf } from '@axe/domain/map-editor/room-windows';
import {
  aroundCell,
  type Built,
  builtKindOf,
  groundUnder,
  roomAt,
  wallLinesIn,
  wayThrough,
} from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf, bundledThing, isSteppedOnto } from '@axe/domain/map-editor/thing-catalogue';
import { type MapSpot, wholeTurn } from '@axe/domain/map-editor/thing-hands';
import { ON_GROUND, wallModelAt } from '@axe/domain/map-editor/wall-floors';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import { cellCenterOf, type CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { type PlaceableModel, placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { isFacedDoor, isFrontDoorOf, isPieredDoor, wallLookOf } from '@axe/domain/tabletop/wall-look';

/** How high the steps before a door are made to lead, in cells. */
const STEPS_MADE = 0.5;
/** How near the line of a wall, and how near along it, what hangs on a cell of that does, in cells. */
const HUNG_WITHIN = 0.6;
const HUNG_ALONG = 0.45;

/**
 * How tall furniture is at least for it to be in the way of a door, and how high over the floor what hangs over one is,
 * in cells.
 */
const IN_THE_WAY_FROM = 0.1;
const HANGS_FROM = 0.5;
/**
 * How far before and behind a door the floor is kept clear, half how wide, and how far along a wall furniture is moved
 * out of that at most, in cells.
 */
const WAY_LONG = 1.1;
const WAY_HALF = 0.45;
const MOVED_AT_MOST = 6;

/** Whether what is built on a cell is a door from one floor to another that lies higher. */
function isSteppedAt(cell: number, { built, footings }: WallsStanding): boolean {
  const { lowest, highest } = footings.get(cell) ?? ON_GROUND;
  return built.get(cell)?.kind === 'door' && highest > lowest;
}

/** Whether something is let into a wall on a cell, or hung in it, that nothing may hang before. */
function isOpening(held: Built | undefined): boolean {
  return held !== undefined && (held.kind !== 'wall' || wallLookOf(held.thing.look.wallLook) !== '');
}

/**
 * The model of the door on a cell, by its name, where it may be hung another way than it is: empty for one held in
 * place, or for none.
 */
function looseDoorAt(cell: number, { built }: WallsStanding): string {
  const held = built.get(cell);
  return held?.kind === 'door' && !held.thing.pinned ? bundledNameOf(held.thing.look.model) : '';
}

/**
 * Where beside a door under the end of an arch the front of its shop goes on, by the cells of wall it does so over;
 * none for any other door.
 */
function frontBeside(cell: number, standing: WallsStanding, grid: CellGrid): readonly number[] {
  const model = looseDoorAt(cell, standing);
  if (!isPieredDoor(model)) return [];
  return besideCell(grid, cell).filter((near) =>
    isFrontDoorOf(model, wallLookOf(standing.built.get(near)?.thing.look.wallLook))
  );
}

/**
 * The things of a map with the door of a shop hung for the arch it stands under the end of to go on over the front
 * beside it, hinged at whichever end that takes.
 */
function withDoorToFront(
  things: readonly SceneThing[],
  cell: number,
  front: readonly number[],
  { built }: WallsStanding,
  grid: CellGrid
): readonly SceneThing[] {
  const { thing: door } = built.get(cell)!;
  const pier = ((door.turn + Number(door.look.modelTurn || 0)) * Math.PI) / 180;
  const [at, to] = [cellCenterOf(grid, cell), cellCenterOf(grid, front[0])];
  const isRight = (to.x - at.x) * Math.cos(pier) + (to.y - at.y) * Math.sin(pier) < 0;
  return isRight
    ? things
    : things.map((thing) => (thing === door ? doorMirroredTo(door, !door.look.doorMirrored) : thing));
}

/**
 * Which way out of doors lies from a cell a door with an outer side hangs in, as a step in cells; null where it hangs
 * between two rooms, or in none.
 */
function waysOut(cell: number, standing: WallsStanding, grid: CellGrid): MapSpot | null {
  if (!isFacedDoor(looseDoorAt(cell, standing))) return null;
  const { built } = standing;
  const open = aroundCell(grid, cell).filter((near) => !built.has(near));
  const sides = [false, true].map((isRoom) => open.filter((near) => (roomAt(built, grid, near) !== null) === isRoom));
  if (sides.some((cells) => cells.length < 1)) return null;
  const [out, room] = sides.map((cells) => {
    const middles = cells.map((near) => cellCenterOf(grid, near));
    const mean = (of: readonly number[]) => of.reduce((sum, one) => sum + one, 0) / of.length / grid.sizePx;
    return { x: mean(middles.map(({ x }) => x)), y: mean(middles.map(({ y }) => y)) };
  });
  return { x: out.x - room.x, y: out.y - room.y };
}

/** The things of a map with a door that has an outer side turned round where it has that in the room. */
function withDoorFacingOut(
  things: readonly SceneThing[],
  cell: number,
  out: MapSpot,
  { built }: WallsStanding
): readonly SceneThing[] {
  const { thing: door } = built.get(cell)!;
  const faces = ((door.turn + Number(door.look.modelTurn || 0)) * Math.PI) / 180;
  if (out.y * Math.cos(faces) - out.x * Math.sin(faces) >= 0) return things;
  return things.map((thing) => (thing === door ? doorTurnedRound(door) : thing));
}

/**
 * The things of a map with what goes with its doors put right, as they have come to hang since `was`: steps before one
 * that leads up to a higher floor, in a house that has such, and none left where there is no such door now; the furniture a
 * room was fitted out with out of the way of it; a lamp that hung where an opening is now on the wall beside that; the
 * door of a shop under the end of the arch of its front; and one with an outer side with that out of doors.
 */
export function withDoorwaysKept(
  scene: GroundedScene,
  was: WallsStanding,
  { grid, newId, nameOf }: Pick<Builder, 'grid' | 'newId'> & { readonly nameOf: (model: PlaceableModel) => string }
): readonly SceneThing[] {
  const now = wallsStanding(scene, grid);
  const lines = wallLinesIn(now.built, grid);
  const inCells = ({ x, y }: MapSpot) => ({ x: x / grid.sizePx, y: y / grid.sizePx });
  let { things = [] } = scene;
  const doors = [...new Set([...was.built.keys(), ...now.built.keys()])];
  const gone = doors.filter((cell) => isSteppedAt(cell, was) && !isSteppedAt(cell, now));
  if (gone.length > 0) {
    const from = gone.map((cell) => inCells(cellCenterOf(grid, cell)));
    things = things.filter((thing) => thing.pinned || !from.some((door) => isStepsTo(thing, door)));
  }
  for (const cell of doors.filter((one) => isOpening(now.built.get(one)) && !isOpening(was.built.get(one)))) {
    things = withLampsAside(things, cell, now, grid);
  }
  const isWay = (held: Built | undefined) => held !== undefined && held.kind !== 'wall';
  for (const cell of doors.filter((one) => isWay(now.built.get(one)) && !isWay(was.built.get(one)))) {
    things = withWayClear(things, cell, now, grid);
  }
  for (const cell of doors) {
    const front = frontBeside(cell, now, grid);
    if (front.length !== 1 || frontBeside(cell, was, grid).join() === front.join()) continue;
    things = withDoorToFront(things, cell, front, now, grid);
  }
  for (const cell of doors) {
    const out = waysOut(cell, now, grid);
    const had = out && waysOut(cell, was, grid);
    if (out && !(had && had.x * out.x + had.y * out.y > 0)) things = withDoorFacingOut(things, cell, out, now);
  }
  const raised = raisedCellsOf(scene.layers, grid);
  const come = doors.filter((cell) => isSteppedAt(cell, now) && !isSteppedAt(cell, was));
  const steps = come.flatMap((cell): SceneThing[] => {
    const model = placeableModelOf(styleOfWall(wallModelAt(cell, now.built, grid))?.doorstep ?? '');
    if (!model) return [];
    const door = inCells(lines.middleOf(cell));
    const turn = (wayThrough(now.built, grid, cell) * Math.PI) / 180;
    const riseOn = (out: MapSpot) => {
      const past = cellIndexAt(grid, (door.x + out.x * 0.9) * grid.sizePx, (door.y + out.y * 0.9) * grid.sizePx);
      return past < 0 ? 0 : (raised.get(past) ?? 0);
    };
    const out = [1, -1]
      .map((side) => ({ x: -Math.sin(turn) * side, y: Math.cos(turn) * side }))
      .reduce((low, other) => (riseOn(other) < riseOn(low) ? other : low));
    const { lowest, highest } = now.footings.get(cell)!;
    const made = bundledThing(model, nameOf(model));
    const far = doorThickOf(now.built.get(cell)!.thing.look) / 2 + made.depth / 2;
    return [
      {
        ...made,
        id: newId(),
        ...{ x: door.x + out.x * far, y: door.y + out.y * far },
        turn: wholeTurn(Math.round((Math.atan2(-out.x, out.y) * 180) / Math.PI)),
        look: { ...made.look, height: (made.look.height * (highest - lowest)) / STEPS_MADE },
      },
    ];
  });
  return steps.length > 0 ? [...things, ...steps] : things;
}

/**
 * The things of a map with the furniture a room was fitted out with that stands before a door, or behind it, moved along the
 * wall out of the way, no further than need be; gone where there is no room for it. What was put there by hand stays.
 */
function withWayClear(
  things: readonly SceneThing[],
  cell: number,
  { built }: WallsStanding,
  grid: CellGrid
): readonly SceneThing[] {
  const lines = wallLinesIn(built, grid);
  const { x, y } = lines.middleOf(cell);
  const turn = (wayThrough(built, grid, cell) * Math.PI) / 180;
  const along = { x: Math.cos(turn), y: Math.sin(turn) };
  /** Whether a cell is of the wall the door hangs in, which what stands against it reaches into. */
  const isOfWall = (one: number) => {
    const at = lines.middleOf(one);
    return Math.abs((at.y - y) * along.x - (at.x - x) * along.y) < grid.sizePx / 2;
  };
  const way = {
    ...{ x: x / grid.sizePx, y: y / grid.sizePx },
    a: Math.abs(along.x) * WAY_HALF + Math.abs(along.y) * WAY_LONG,
    b: Math.abs(along.y) * WAY_HALF + Math.abs(along.x) * WAY_LONG,
  };
  const isStanding = (thing: SceneThing) =>
    !builtKindOf(thing) &&
    thing.look.height >= IN_THE_WAY_FROM &&
    thing.lift < HANGS_FROM &&
    // What is walked into, as a porch is, bars no way.
    thing.look.passage !== 'open';
  const isInTheWay = (thing: SceneThing) =>
    thing.fitting === true &&
    !thing.pinned &&
    isStanding(thing) &&
    !isSteppedOnto(thing) &&
    !isApart(standOf(thing), way);
  const steps = Array.from({ length: MOVED_AT_MOST * 4 }, (_, at) => (at + 1) / 4).flatMap((by) => [by, -by]);
  let kept = things;
  for (const thing of things.filter(isInTheWay)) {
    const ground = groundUnder(thing, built, grid);
    const room = ground < 0 ? null : roomAt(built, grid, ground);
    const isClear = (one: number) => {
      if (room?.cells.has(one)) return true;
      if (built.has(one)) return isOfWall(one) && (!room || besideCell(grid, one).some((near) => room.cells.has(near)));
      return !room && one >= 0 && !roomAt(built, grid, one);
    };
    const others = [way, ...kept.filter((other) => other !== thing && isStanding(other)).map(standOf)];
    const moved = steps
      .map((by): SceneThing => ({ ...thing, x: thing.x + along.x * by, y: thing.y + along.y * by }))
      .find((one) => cellsOn(one, grid).every(isClear) && others.every((other) => isApart(standOf(one), other)));
    kept = kept.flatMap((one) => (one === thing ? (moved ?? []) : [one]));
  }
  return kept;
}

/**
 * The things of a map with a lamp a room was fitted out with that hangs on a cell of wall put on a plain one beside it,
 * or taken away where there is none.
 */
function withLampsAside(
  things: readonly SceneThing[],
  cell: number,
  { built }: WallsStanding,
  grid: CellGrid
): readonly SceneThing[] {
  const lines = wallLinesIn(built, grid);
  const at = (one: number) => {
    const { x, y } = lines.middleOf(one);
    return { x: x / grid.sizePx, y: y / grid.sizePx };
  };
  const turn = (wayThrough(built, grid, cell) * Math.PI) / 180;
  const hangsOn = (thing: SceneThing, spot: MapSpot) => {
    const [dx, dy] = [thing.x - spot.x, thing.y - spot.y];
    const [along, across] = [dx * Math.cos(turn) + dy * Math.sin(turn), dy * Math.cos(turn) - dx * Math.sin(turn)];
    const isLamp = thing.fitting === true && !thing.pinned && thing.lift > 0 && thing.look.light.enabled;
    return isLamp && Math.abs(along) < HUNG_ALONG && Math.abs(across) < HUNG_WITHIN;
  };
  const from = at(cell);
  if (!things.some((thing) => hangsOn(thing, from))) return things;
  const beside = besideCell(grid, cell).filter(
    (near) => near >= 0 && lines.joins(cell, near) && !isOpening(built.get(near))
  );
  return things.flatMap((thing) => {
    if (!hangsOn(thing, from)) return [thing];
    const free = beside.map(at).find((spot) => !things.some((other) => hangsOn(other, spot)));
    return free ? [{ ...thing, x: thing.x + free.x - from.x, y: thing.y + free.y - from.y }] : [];
  });
}
