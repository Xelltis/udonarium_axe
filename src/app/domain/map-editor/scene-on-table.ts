import { floorsToWalls } from '@axe/domain/map-editor/floors-to-walls';
import type { MapScene } from '@axe/domain/map-editor/scene';
import { thingsWaiting } from '@axe/domain/map-editor/scene-things';
import { sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import { storeyOfSlab, thingsOfStoreys } from '@axe/domain/map-editor/storey-things';
import { storeysLaid, triggersOver } from '@axe/domain/map-editor/storeys';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';

/** What of a map a table has, as it was read from the table or last laid on it, but for the things standing there. */
export interface SceneOnTable {
  /** The floor, told in full; empty where the table was never given the floor of this map. */
  readonly floor: string;
  /** Each layer painted for what it does or raising the ground, told in full, by its id. */
  readonly painted: Readonly<Record<string, string>>;
  /** The floor of each storey over the ground, told in full with how high and in which pieces it is laid, by the number of it. */
  readonly storeys?: Readonly<Record<string, string>>;
}

/** What the table has of a map begun anew or opened from a file. */
export const NOTHING_ON_TABLE: SceneOnTable = { floor: '', painted: {} };

/** All of a map that its floor is painted from, told in full, to tell whether it was changed. */
export function floorOf(scene: MapScene): string {
  const { cols, rows, cellPx, gridType, background, layers } = floorsToWalls(scene);
  const painted = layers.filter(({ kind }) => kind !== 'function' && kind !== 'relief');
  return JSON.stringify([cols, rows, cellPx, gridType, background, painted]);
}

/**
 * The layers of a map that do something on the table, told in full by id: neither what one is called nor whether it is
 * shown is any of it.
 */
export function paintedOf(scene: MapScene): Record<string, string> {
  const painted: Record<string, string> = {};
  for (const layer of [...scene.layers, ...triggersOver(scene)]) {
    if (layer.kind === 'function') {
      const cells = Object.keys(layer.cells);
      if (cells.length > 0) painted[layer.id] = JSON.stringify([layer.role, layer.spec, cells.sort()]);
    } else if (layer.kind === 'relief') {
      const { id: _id, name: _name, visible: _visible, locked: _locked, opacity: _opacity, ...ground } = layer;
      painted[layer.id] = JSON.stringify(ground);
    }
  }
  return painted;
}

/**
 * The floors of the storeys over the ground, each told in full with how high and in which pieces it is laid, by the
 * number of it.
 */
export function upperFloorsOf(scene: MapScene, ground = sceneGroundOf(scene)): Record<string, string> {
  if (!scene.upper) return {};
  const told = storeysLaid(scene, ground)
    .slice(1)
    .filter(({ slabs }) => slabs.length > 0);
  return Object.fromEntries(
    told.map(({ storey, scene: own, floorAt, slabs }) => [storey, JSON.stringify([floorOf(own), floorAt, slabs])])
  );
}

/**
 * Whether two floors of storeys told by {@link upperFloorsOf} are painted alike, however high and in whichever pieces
 * each is laid.
 */
export function arePaintedAlike(one: string | undefined, other: string | undefined): boolean {
  const paintOf = (told: string) => (JSON.parse(told) as unknown[])[0];
  return one !== undefined && other !== undefined && paintOf(one) === paintOf(other);
}

/** What a table has of a map once all of it is laid there. */
export function allOnTable(scene: MapScene): SceneOnTable {
  const storeys = upperFloorsOf(scene);
  const told = { floor: floorOf(scene), painted: paintedOf(scene) };
  return Object.keys(storeys).length > 0 ? { ...told, storeys } : told;
}

/**
 * How many changes of a map the table does not have: the things set down, changed and taken away one by one,
 * each layer painted for what it does, and the floor as one. `stands` tells which blocks are on the table still.
 */
export function changesWaiting(
  scene: MapScene,
  { floor, painted, storeys = {} }: SceneOnTable,
  stands: (identifier: string) => boolean
): number {
  const grid = cellGridOf(scene.cols, scene.rows, scene.cellPx, scene.gridType);
  const now = paintedOf(scene);
  const layers = [...new Set([...Object.keys(now), ...Object.keys(painted)])].filter((id) => now[id] !== painted[id]);
  const ground = sceneGroundOf(scene);
  const floors = upperFloorsOf(scene, ground);
  // The pieces of a floor are counted with the floor of their storey.
  const slabs = Object.entries(scene.laid ?? {}).filter(([id]) => storeyOfSlab(id) !== null);
  const laid = Object.fromEntries(Object.entries(scene.laid ?? {}).filter(([id]) => storeyOfSlab(id) === null));
  const broken = new Set(slabs.filter(([, was]) => !stands(was.identifier)).map(([id]) => `${storeyOfSlab(id)}`));
  const relaid = [...new Set([...Object.keys(floors), ...Object.keys(storeys)])].filter(
    (storey) => floors[storey] !== storeys[storey] || broken.has(storey)
  );
  return (
    thingsWaiting(thingsOfStoreys(scene, ground), laid, grid, stands) +
    layers.length +
    relaid.length +
    (floorOf(scene) === floor ? 0 : 1)
  );
}

/**
 * What a table has of a map read back from where it was put by. Reading a map may tell it otherwise than it was
 * told before, though it is the same map: what the table had of it as it was put by is told as it reads now.
 */
export function onTableReadBack(was: SceneOnTable, putBy: MapScene, read: MapScene): SceneOnTable {
  const [before, now] = [paintedOf(putBy), paintedOf(read)];
  return {
    floor: floorOf(putBy) === was.floor ? floorOf(read) : was.floor,
    painted: readAgain(was.painted, before, now),
    ...(was.storeys ? { storeys: readAgain(was.storeys, upperFloorsOf(putBy), upperFloorsOf(read)) } : {}),
  };
}

/** What a table has of each part of a map, told as the part reads now where the table had it as it was put by. */
function readAgain(
  was: Readonly<Record<string, string>>,
  before: Readonly<Record<string, string>>,
  now: Readonly<Record<string, string>>
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(was).map(([id, told]) => [id, before[id] === told ? (now[id] ?? told) : told])
  );
}

/** Reads what {@link SceneOnTable} was written as; what is none tells of a table that has nothing of the map. */
export function readSceneOnTable(written: string): SceneOnTable {
  try {
    const { floor, painted, storeys } = JSON.parse(written) as Partial<SceneOnTable>;
    if (typeof floor !== 'string' || typeof painted !== 'object' || painted === null) return NOTHING_ON_TABLE;
    return { floor, painted, ...(typeof storeys === 'object' && storeys !== null ? { storeys } : {}) };
  } catch {
    return NOTHING_ON_TABLE;
  }
}
