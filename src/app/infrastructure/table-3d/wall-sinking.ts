import { cellIndexAt, type CellPoint, sameCellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import type { LowWalls } from '@axe/domain/tabletop/world/near-walls';

/** How long a wall takes to sink to where it is drawn low, and to rise again, in milliseconds. */
export const WALL_SINK_MS = 200;

/**
 * How far the walls of each cell of a board have sunk, from 0 standing to 1 drawn low, as the walls
 * hiding the ground the pieces stand on go down and come up again a little at a time.
 */
export class WallSinking {
  private low: LowWalls | null = null;
  /** The cells the board was last told of in, which a wall still rising is read by. */
  private grid: LowWalls['grid'] | null = null;
  /** The cells whose walls have begun to sink and are not all the way up again, each with how far it has sunk. */
  private readonly sunk = new Map<number, number>();
  private lastMs: number | null = null;
  /** Whether the walls went to where they are at once, with nobody told yet that they moved. */
  private jumped = false;

  /** Whether no wall has sunk at all. */
  get level(): boolean {
    return this.sunk.size === 0;
  }

  /**
   * Sets the walls to be drawn low from now on, or none with null. Walls on a board of other cells are
   * at once where they are to be.
   */
  set(low: LowWalls | null): void {
    const was = this.low;
    this.low = low && low.cells.size > 0 ? low : null;
    if (was && low && !sameCellGrid(was.grid, low.grid)) {
      this.sunk.clear();
      for (const cell of low.cells) this.sunk.set(cell, 1);
      this.jumped = true;
    }
    if (low) this.grid = low.grid;
  }

  /**
   * Moves the walls on to a moment, in milliseconds, or at once to where they are to be where nothing
   * is to move by itself; answers whether any moved, those that went at once as they were set among them.
   */
  advance(timeMs: number, moving: boolean): boolean {
    const step = moving ? Math.max(0, timeMs - (this.lastMs ?? timeMs)) / WALL_SINK_MS : 1;
    let moved = this.jumped;
    this.jumped = false;
    for (const cell of this.low?.cells ?? []) {
      const at = this.sunk.get(cell) ?? 0;
      if (at >= 1) continue;
      this.sunk.set(cell, Math.min(1, at + step));
      moved = true;
    }
    for (const [cell, at] of this.sunk) {
      if (this.low?.cells.has(cell)) continue;
      if (at - step <= 0) this.sunk.delete(cell);
      else this.sunk.set(cell, at - step);
      moved = true;
    }
    this.lastMs = moved ? timeMs : null;
    return moved;
  }

  /** How far what stands over some cells has sunk, told by their middles in table pixels: as far as the lowest of them. */
  shareOver(middles: readonly CellPoint[]): number {
    if (this.sunk.size === 0 || !this.grid) return 0;
    let share = 0;
    for (const { x, y } of middles) share = Math.max(share, this.sunk.get(cellIndexAt(this.grid, x, y)) ?? 0);
    return share * share * (3 - 2 * share);
  }
}
