import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCount, CellGrid, sameCellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import type { ByStorey } from '@axe/domain/tabletop/storeys/storey-cells';

export interface FogRecord {
  generation: number;
  grid: CellGrid;
  /** The ground the party has been over, and of each storey over it by itself. */
  bits: CellBits[];
  /** The pieces the party has met, kept alongside the ground and thrown away with it. */
  found: Set<string>;
}

export interface StoredFog {
  generation: number;
  bits: ByStorey;
  found: ReadonlySet<string>;
}

/**
 * What this client holds of the party's map, after taking in what has arrived.
 *
 * The running total is thrown away rather than merged when the record it belongs to is gone:
 * a board that has been rebuilt on a different grid, or one somebody has cleared. Merged, a
 * clearing would last only until the next thing anybody saw, when the total that outlived it
 * would be written straight back over the top.
 */
export function mergeFogRecord(
  held: FogRecord | null,
  grid: CellGrid,
  stored: StoredFog | null,
  visible: ByStorey,
  seen: ReadonlySet<string> = new Set()
): FogRecord {
  const generation = stored?.generation ?? 0;
  const fresh = !held || !sameCellGrid(held.grid, grid) || held.generation !== generation;
  const before = fresh ? [] : held.bits;
  const bits = visible.map((_, at) => before[at] ?? new CellBits(cellCount(grid)));
  const found = fresh ? new Set<string>() : held.found;
  if (stored) {
    bits.forEach((storey, at) => stored.bits[at] && storey.or(stored.bits[at]));
    for (const identifier of stored.found) found.add(identifier);
  }
  bits.forEach((storey, at) => storey.or(visible[at]));
  for (const identifier of seen) found.add(identifier);
  return { generation, grid, bits, found };
}
