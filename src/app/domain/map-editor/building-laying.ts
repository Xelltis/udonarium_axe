import { layRoomFloor } from '@axe/domain/map-editor/room-floor';
import { type Builder, withoutBuilt } from '@axe/domain/map-editor/room-making';
import { stoodOnFeet, wallsStanding } from '@axe/domain/map-editor/room-rise';
import { builtKindOf, cellsUnderThing } from '@axe/domain/map-editor/rooms';
import type { FillStyle, MapScene } from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { raisedUnderIn } from '@axe/domain/map-editor/scene-world';
import { isFlightStair, isSpiralStair } from '@axe/domain/map-editor/stairwells';
import { addStorey, floorAtOf, riseOver, setStoreyRise, storeysOf } from '@axe/domain/map-editor/storeys';
import { isWall } from '@axe/domain/map-editor/thing-catalogue';

/** One storey of a building: what stands on it, and what each of its cells is laid with. */
export interface BuildingStorey {
  readonly things: readonly SceneThing[];
  readonly floors: ReadonlyMap<number, FillStyle>;
}

/** What laying a building on a map needs of whoever asks for it, besides what building does. */
export interface Laying {
  readonly builder: Builder;
  /** What the layer of its floors is called where the map has none yet. */
  readonly floorName: string;
  /** How far over the ground its lowest floor lies, on posts, in cells. */
  readonly foot?: number;
}

/**
 * How tall the storeys of a building are to be, each as tall as is told, or for it to come up to the storey over it where
 * the map has that already.
 */
export function heightsOnMap(whole: MapScene, count: number, tall: number, foot = 0): number[] {
  const has = storeysOf(whole).length;
  return Array.from({ length: count }, (_, at) => {
    const under = at === 0 ? foot : 0;
    if (at + 1 < has) return floorAtOf(whole, at + 2) - floorAtOf(whole, at + 1) - under;
    const isBuilt = at < has && (storeysOf(whole)[at].things ?? []).some(isWall);
    return isBuilt ? Math.max(tall, riseOver(storeysOf(whole)[at]) - under) : tall;
  });
}

/** Lays a building over some cells of a map from its ground up, a storey of the map to each of its own, in place of whatever was built where it lies. */
export function layBuilding(
  whole: MapScene,
  built: readonly BuildingStorey[],
  cells: ReadonlySet<number>,
  heights: readonly number[],
  laying: Laying
): void {
  const { foot = 0 } = laying;
  built.forEach((one, at) => {
    if (storeysOf(whole).length <= at) {
      addStorey(whole);
      setStoreyRise(whole, at + 1, heights[at - 1] + (at === 1 ? foot : 0));
    }
    layStorey(storeysOf(whole)[at], one, cells, { ...laying, foot: at === 0 ? foot : 0 });
  });
}

/** Whether a thing came with a building, and goes where another is built in its place. */
function isOfBuilding(thing: SceneThing): boolean {
  return thing.fitting === true || thing.step === true || isSpiralStair(thing) || isFlightStair(thing);
}

function layStorey(
  storey: MapScene,
  { things, floors }: BuildingStorey,
  cells: ReadonlySet<number>,
  { builder, floorName, foot = 0 }: Laying
): void {
  const { grid } = builder;
  const isGone = (thing: SceneThing) =>
    isOfBuilding(thing) && cellsUnderThing({ ...thing, width: 1, depth: 1 }, grid).some((cell) => cells.has(cell));
  const rest = withoutBuilt(storey.things ?? [], cells, builder).filter((thing) => !isGone(thing));
  storey.things = rest;
  const was = wallsStanding(storey, grid);
  storey.things = [...rest, ...things];
  const byFill = new Map<string, { readonly fill: FillStyle; readonly cells: number[] }>();
  for (const [cell, fill] of floors) {
    const key = JSON.stringify(fill);
    const held = byFill.get(key) ?? { fill, cells: [] };
    held.cells.push(cell);
    byFill.set(key, held);
  }
  for (const { fill, cells: laid } of byFill.values()) layRoomFloor(storey, laid, fill, floorName, grid, foot);
  if (foot === 0) return;
  const stood = stoodOnFeet(storey, was, {}, builder);
  const own = new Set(things.map(({ id }) => id));
  storey.things = stood;
  const raisedUnder = raisedUnderIn(storey);
  // What reaches out past the walls stands as high as the floor within them does all the same.
  storey.things = stood.map((thing) => {
    if (!own.has(thing.id) || builtKindOf(thing)) return thing;
    return { ...thing, lift: thing.lift + foot - raisedUnder(thing) };
  });
}
