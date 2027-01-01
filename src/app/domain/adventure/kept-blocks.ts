import { ObjectStore } from '@axe/core/sync/object-store';
import { DataElement } from '@axe/domain/data/data-element';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { Terrain } from '@axe/domain/tabletop/terrain';

/**
 * The same reading of the blocks of a table, on a grid or by how many pixels a cell of it is, worked out again only once
 * one of them, or a value of any, has changed.
 *
 * An adventure is read off its table anew for every step taken on it and for every foe that walks its round, some times
 * over for the one step, and next to nothing of its walls, its doors and its furniture changes between. What is handed
 * back is the very thing handed back before, and is to be left as it is.
 */
export function keptOfBlocks<T, On extends CellGrid | number = CellGrid>(
  read: (on: On, blocks: readonly Terrain[]) => T
): (on: On, blocks: readonly Terrain[]) => T {
  let last: { on: On; blocks: readonly Terrain[]; changes: number; told: T } | null = null;
  return (on, blocks) => {
    const store = ObjectStore.instance;
    const changes = store.changesOf(Terrain.aliasName) + store.changesOf(DataElement.aliasName);
    if (last && last.changes === changes && isSameGrid(last.on, on) && areSame(last.blocks, blocks)) return last.told;
    const told = read(on, blocks);
    last = { on, blocks: [...blocks], changes, told };
    return told;
  };
}

function isSameGrid(a: CellGrid | number, b: CellGrid | number): boolean {
  if (typeof a === 'number' || typeof b === 'number') return a === b;
  return a.cols === b.cols && a.rows === b.rows && a.sizePx === b.sizePx && a.type === b.type;
}

function areSame(a: readonly Terrain[], b: readonly Terrain[]): boolean {
  return a.length === b.length && a.every((one, at) => one === b[at]);
}
