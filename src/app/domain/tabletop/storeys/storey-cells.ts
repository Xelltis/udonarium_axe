import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCount, type CellGrid, forEachCell } from '@axe/domain/tabletop/fog/cell-grid';
import { floorSeenAt, type StoreyFloors } from '@axe/domain/tabletop/storeys/floor-between';

/** Cells told apart by the storey they are of, the ground first. */
export type ByStorey = readonly CellBits[];

/** The cells of one of the storeys; those of the highest told of for one over it. */
export function cellsOnStorey(by: ByStorey, storey: number): CellBits {
  return by[Math.min(by.length, Math.max(1, storey)) - 1];
}

/**
 * Which storey of what is built on a table is met at each cell of its grid by whoever looks down from one of them, for
 * what is kept of the cells of a table, as where the party has been, to be kept of each storey by itself.
 */
export class StoreyCells {
  /** The storey met at each cell, and how high it is there, by the storey looked down from. */
  private readonly met: readonly { readonly storey: Uint8Array; readonly topPx: Float64Array }[];

  constructor(
    floors: StoreyFloors,
    readonly grid: CellGrid
  ) {
    const count = cellCount(grid);
    this.met = Array.from({ length: floors.count }, (_, at) => {
      const met = { storey: new Uint8Array(count).fill(1), topPx: new Float64Array(count) };
      if (at === 0) return met;
      forEachCell(grid, (cell, x, y) => {
        const seen = floorSeenAt(floors, x, y, at + 1);
        met.storey[cell] = seen.storey;
        met.topPx[cell] = seen.topPx;
      });
      return met;
    });
  }

  get count(): number {
    return this.met.length;
  }

  /** Which storey is met at a cell by whoever looks down from one. */
  storeyAt(cell: number, from: number): number {
    return this.metFrom(from).storey[cell];
  }

  /** None of the cells of any storey. */
  bare(): CellBits[] {
    return this.met.map(() => new CellBits(cellCount(this.grid)));
  }

  /** Adds the cells an eye on one of the storeys sees to those of the storeys it sees them of. */
  spread(cells: CellBits, from: number, into: readonly CellBits[]): void {
    const { storey } = this.metFrom(from);
    for (let cell = 0; cell < cells.count; cell++) if (cells.get(cell)) into[storey[cell] - 1].set(cell);
  }

  /** The cells of all the storeys as they lie over one another for whoever looks down on them from one. */
  seenFrom(by: ByStorey, from: number): CellBits {
    const { storey } = this.metFrom(from);
    const seen = new CellBits(cellCount(this.grid));
    for (let cell = 0; cell < seen.count; cell++) if (by[storey[cell] - 1].get(cell)) seen.set(cell);
    return seen;
  }

  /** How high what is met at each cell is over the board, the raised ground under it as told, in table pixels. */
  heightsFrom(from: number, ground: Float64Array | null): Float64Array {
    const { storey, topPx } = this.metFrom(from);
    return topPx.map((top, cell) => (storey[cell] > 1 ? top : (ground?.[cell] ?? 0)));
  }

  private metFrom(storey: number) {
    return this.met[Math.min(this.count, Math.max(1, storey)) - 1];
  }
}
