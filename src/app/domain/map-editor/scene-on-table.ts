import type { MapScene } from '@axe/domain/map-editor/scene';
import { thingsWaiting } from '@axe/domain/map-editor/scene-things';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';

/** What of a map a table has, as it was read from the table or last laid on it, but for the things standing there. */
export interface SceneOnTable {
  /** The floor, told in full; empty where the table was never given the floor of this map. */
  readonly floor: string;
  /** Each layer painted for what it does or raising the ground, told in full, by its id. */
  readonly painted: Readonly<Record<string, string>>;
}

/** What the table has of a map begun anew or opened from a file. */
export const NOTHING_ON_TABLE: SceneOnTable = { floor: '', painted: {} };

/** All of a map that its floor is painted from, told in full, to tell whether it was changed. */
export function floorOf({ cols, rows, cellPx, gridType, background, layers }: MapScene): string {
  const painted = layers.filter(({ kind }) => kind !== 'function' && kind !== 'relief');
  return JSON.stringify([cols, rows, cellPx, gridType, background, painted]);
}

/** The layers of a map that do something on the table, told in full by id: neither what one is called nor whether it is shown is any of it. */
export function paintedOf({ layers }: MapScene): Record<string, string> {
  const painted: Record<string, string> = {};
  for (const layer of layers) {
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

/** What a table has of a map once all of it is laid there. */
export function allOnTable(scene: MapScene): SceneOnTable {
  return { floor: floorOf(scene), painted: paintedOf(scene) };
}

/**
 * How many changes of a map the table does not have: the things set down, changed and taken away one by one,
 * each layer painted for what it does, and the floor as one. `stands` tells which blocks are on the table still.
 */
export function changesWaiting(
  scene: MapScene,
  { floor, painted }: SceneOnTable,
  stands: (identifier: string) => boolean
): number {
  const grid = cellGridOf(scene.cols, scene.rows, scene.cellPx, scene.gridType);
  const now = paintedOf(scene);
  const layers = [...new Set([...Object.keys(now), ...Object.keys(painted)])].filter((id) => now[id] !== painted[id]);
  return (
    thingsWaiting(scene.things ?? [], scene.laid ?? {}, grid, stands) +
    layers.length +
    (floorOf(scene) === floor ? 0 : 1)
  );
}

/**
 * What a table has of a map read back from where it was put by. Reading a map may tell it otherwise than it was
 * told before, though it is the same map: what the table had of it as it was put by is told as it reads now.
 */
export function onTableReadBack(was: SceneOnTable, putBy: MapScene, read: MapScene): SceneOnTable {
  const [before, now] = [paintedOf(putBy), paintedOf(read)];
  const painted = Object.entries(was.painted).map(([id, told]) => [id, before[id] === told ? (now[id] ?? told) : told]);
  return {
    floor: floorOf(putBy) === was.floor ? floorOf(read) : was.floor,
    painted: Object.fromEntries(painted) as Record<string, string>,
  };
}

/** Reads what {@link SceneOnTable} was written as; what is none tells of a table that has nothing of the map. */
export function readSceneOnTable(written: string): SceneOnTable {
  try {
    const { floor, painted } = JSON.parse(written) as Partial<SceneOnTable>;
    if (typeof floor !== 'string' || typeof painted !== 'object' || painted === null) return NOTHING_ON_TABLE;
    return { floor, painted };
  } catch {
    return NOTHING_ON_TABLE;
  }
}
