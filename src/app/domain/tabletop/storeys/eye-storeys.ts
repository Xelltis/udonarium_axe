import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCount, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import type { VisibleCellsOptions } from '@axe/domain/tabletop/fog/visible-cells';
import type { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { type FloorPoint, type StoreyFloors, storeyStoodOn } from '@axe/domain/tabletop/storeys/floor-between';
import { type ByStorey, StoreyCells } from '@axe/domain/tabletop/storeys/storey-cells';
import { storeyOf } from '@axe/domain/tabletop/storeys/storey-tag';
import { type BlockingCells, collectBlockingCells, type SceneBlock } from '@axe/domain/tabletop/vision-scene-standing';

/** What is in the middle of which an eye stands, as the cells it reaches are worked out from. */
export type EyeSurroundings = Pick<
  VisibleCellsOptions,
  'blocking' | 'blockingTops' | 'blockingBases' | 'groundHeights'
>;

/** What the storeys of a table are read from for the eyes on it: the floors of them, none where it has but the ground. */
export interface EyeStoreysGround {
  readonly floors: StoreyFloors | null;
  readonly grid: CellGrid;
  readonly blocks: readonly SceneBlock[];
  readonly ground: GroundSurface;
  /** How high the raised ground is under each cell, in table pixels; null where it is flat. */
  readonly heights: Float64Array | null;
}

/**
 * The eyes of a table by the storey each is on, for the cells they reach to be worked out on that and kept of each
 * storey by itself: one on an upper storey sees the floor of it, and what is under it where that is open. On a table of
 * the ground alone there is one storey, seen as it always was.
 */
export class EyeStoreys {
  private readonly met: StoreyCells | null;
  private readonly around = new Map<number, EyeSurroundings>();

  constructor(private readonly from: EyeStoreysGround) {
    this.met = from.floors && new StoreyCells(from.floors, from.grid);
  }

  /** Which storey an eye is on, the ground being the first. */
  storeyOf(eye: FloorPoint): number {
    return this.from.floors ? storeyStoodOn(this.from.floors, eye, 0) : 1;
  }

  /** What is in the way of an eye, by the storey it is on. */
  surroundingsOf(eye: FloorPoint): EyeSurroundings {
    return this.upTo(this.storeyOf(eye));
  }

  /** What is built on a storey and under it, and how high what is looked down on from there is. */
  upTo(storey: number): EyeSurroundings {
    const known = this.around.get(storey);
    if (known) return known;
    const { cells, tops, bases } = this.wallsUpTo(storey);
    const { heights } = this.from;
    const groundHeights = storey > 1 ? this.met!.heightsFrom(storey, heights) : heights;
    const around = { blocking: cells, blockingTops: tops, blockingBases: bases, groundHeights };
    this.around.set(storey, around);
    return around;
  }

  /** The cells walls stand on for an eye on a storey: those standing on what it meets there and over it, not those under the floor. */
  private wallsUpTo(storey: number): BlockingCells {
    const { grid, blocks, ground } = this.from;
    const met = this.met;
    if (!met) return collectBlockingCells(blocks, grid, ground);
    const count = cellCount(grid);
    const walls = {
      cells: new CellBits(count),
      tops: new Float32Array(count),
      bases: new Float32Array(count).fill(Infinity),
    };
    for (let of = 1; of <= storey; of++) {
      const built = blocks.filter((block) => storeyOf({ storey: block.storey ?? '' }) === of);
      if (built.length < 1) continue;
      const { cells, tops, bases } = collectBlockingCells(built, grid, ground);
      for (let cell = 0; cell < count; cell++) {
        if (!cells.get(cell) || met.storeyAt(cell, storey) > of) continue;
        walls.cells.set(cell);
        walls.tops[cell] = Math.max(walls.tops[cell], tops[cell]);
        walls.bases[cell] = Math.min(walls.bases[cell], bases[cell]);
      }
    }
    return walls;
  }

  /** The cells the eyes given reach between them, those of each storey by themselves. */
  reachedBy(eyes: Iterable<readonly [eye: FloorPoint, cells: CellBits]>): CellBits[] {
    const by = this.met?.bare() ?? [new CellBits(cellCount(this.from.grid))];
    for (const [eye, cells] of eyes) {
      if (this.met) this.met.spread(cells, this.storeyOf(eye), by);
      else by[0].or(cells);
    }
    return by;
  }

  /** The cells of the storeys as they lie over one another for whoever looks down on them from one. */
  seenFrom(by: ByStorey, storey: number): CellBits {
    return this.met && by.length > 1 ? this.met.seenFrom(by, storey) : by[0];
  }
}
