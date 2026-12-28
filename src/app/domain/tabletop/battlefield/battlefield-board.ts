import {
  BATTLEFIELD_GROUND_IDS,
  type BattlefieldGroundId,
  isWalkedGround,
} from '@axe/domain/tabletop/battlefield/battlefield-ground';
import { hexStepsAt, ORTHOGONAL_STEPS, SQUARE_STEPS_WITH_CORNERS } from '@axe/domain/tabletop/cell-steps';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { isFlatTopGrid, isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import type { MapPoint, MapRect } from '@axe/domain/tabletop/map-blocks';

/** The number each kind of ground is kept as, its place in the list of them. */
const GROUND_NUMBER = Object.fromEntries(BATTLEFIELD_GROUND_IDS.map((id, at) => [id, at])) as Record<
  BattlefieldGroundId,
  number
>;

/** What has been laid on the cells of a battlefield while it is being laid out, all plain to begin with. */
export class BattlefieldBoard {
  /** The kind of ground of every cell, row by row, by its place in {@link BATTLEFIELD_GROUND_IDS}. */
  readonly ground: Uint8Array;
  /** The cells set aside for the sides to come up on, which nothing may be laid over. */
  readonly kept: Uint8Array;
  /** The cells before the gates of what is built, which only a road may be laid over. */
  readonly approaches: Uint8Array;
  /** The cells to the sides of each and all about it, kept once they have been asked for. */
  private readonly sides: (readonly number[])[] = [];
  private readonly about: (readonly number[])[] = [];

  constructor(
    readonly width: number,
    readonly height: number,
    readonly gridType: GridType
  ) {
    this.ground = new Uint8Array(width * height);
    this.kept = new Uint8Array(width * height);
    this.approaches = new Uint8Array(width * height);
  }

  get isHex(): boolean {
    return isHexGrid(this.gridType);
  }

  get cells(): number {
    return this.ground.length;
  }

  holds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  index(x: number, y: number): number {
    return y * this.width + x;
  }

  point(index: number): MapPoint {
    return { x: index % this.width, y: Math.floor(index / this.width) };
  }

  /** The kind of ground of a cell. */
  at(index: number): BattlefieldGroundId {
    return BATTLEFIELD_GROUND_IDS[this.ground[index]];
  }

  lay(index: number, ground: BattlefieldGroundId): void {
    this.ground[index] = GROUND_NUMBER[ground];
  }

  layRect(rect: MapRect, ground: BattlefieldGroundId): void {
    for (const index of this.cellsOf(rect)) this.lay(index, ground);
  }

  /** Whether the country may have the cell for whatever it grows or floods: neither set aside nor before a gate. */
  isSpare(index: number): boolean {
    return !this.kept[index] && !this.approaches[index];
  }

  /** Keeps the cells just outside the gates of something built clear, so that a way can always come up to them. */
  keepApproaches(rect: MapRect, gates: readonly number[]): void {
    const within = new Set(this.cellsOf(rect));
    for (const gate of gates) {
      for (const next of this.sidesOf(gate)) if (!within.has(next)) this.approaches[next] = 1;
    }
  }

  isAny(index: number, grounds: ReadonlySet<BattlefieldGroundId>): boolean {
    return grounds.has(this.at(index));
  }

  isWalked(index: number): boolean {
    return isWalkedGround(this.at(index));
  }

  /** How many cells are of any of the kinds. */
  count(...grounds: readonly BattlefieldGroundId[]): number {
    const numbers = new Set(grounds.map((ground) => GROUND_NUMBER[ground]));
    let total = 0;
    for (const ground of this.ground) if (numbers.has(ground)) total++;
    return total;
  }

  /** A mask of the cells of any of the kinds, 1 for each and 0 for the rest. */
  maskOf(...grounds: readonly BattlefieldGroundId[]): Uint8Array {
    const numbers = new Set(grounds.map((ground) => GROUND_NUMBER[ground]));
    return this.ground.map((ground) => (numbers.has(ground) ? 1 : 0));
  }

  /** The cells of a rectangle that lie on the board, row by row. */
  cellsOf(rect: MapRect): number[] {
    const cells: number[] = [];
    for (let y = Math.max(0, rect.y); y < Math.min(this.height, rect.y + rect.h); y++) {
      for (let x = Math.max(0, rect.x); x < Math.min(this.width, rect.x + rect.w); x++) cells.push(this.index(x, y));
    }
    return cells;
  }

  /**
   * The cells straight above, below and to either side of one, which is next to it whatever the shape
   * of the cells: hexes lie next to the ones numbered so too, among others. What is joined by these
   * alone is joined for every piece, on every board.
   */
  sidesOf(index: number): readonly number[] {
    return (this.sides[index] ??= this.stepped(index, ORTHOGONAL_STEPS));
  }

  /** Every cell a piece may step to from one: eight round a square, six round a hex. */
  aroundOf(index: number): readonly number[] {
    return (this.about[index] ??= this.stepped(index, this.stepsAbout(index)));
  }

  private stepsAbout(index: number): readonly (readonly [number, number])[] {
    if (!this.isHex) return SQUARE_STEPS_WITH_CORNERS;
    const { x, y } = this.point(index);
    return hexStepsAt(isFlatTopGrid(this.gridType), x, y);
  }

  private stepped(index: number, steps: readonly (readonly [number, number])[]): number[] {
    const { x, y } = this.point(index);
    const cells: number[] = [];
    for (const [dx, dy] of steps) if (this.holds(x + dx, y + dy)) cells.push(this.index(x + dx, y + dy));
    return cells;
  }

  /** The stretches a mask falls into, each the cells joined side to side, the largest first. */
  stretchesOf(mask: Uint8Array): number[][] {
    const seen = new Uint8Array(mask.length);
    const stretches: number[][] = [];
    for (let start = 0; start < mask.length; start++) {
      if (!mask[start] || seen[start]) continue;
      const stretch = [start];
      seen[start] = 1;
      for (let at = 0; at < stretch.length; at++) {
        for (const next of this.sidesOf(stretch[at])) {
          if (!mask[next] || seen[next]) continue;
          seen[next] = 1;
          stretch.push(next);
        }
      }
      stretches.push(stretch);
    }
    return stretches.sort((left, right) => right.length - left.length);
  }
}
