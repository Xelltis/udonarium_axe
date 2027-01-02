import { type CellBox } from '@axe/domain/map-editor/rooms';
import { type MapSpot } from '@axe/domain/map-editor/thing-hands';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import type { Side } from '@axe/domain/tabletop/cell-steps';
import { cellCenterOf, type CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { type WallLines, wallLinesOf } from '@axe/domain/tabletop/wall-line';

/** The way out over each side of a board, across and down. */
const WAYS: Readonly<Record<Side, MapSpot>> = {
  n: { x: 0, y: -1 },
  e: { x: 1, y: 0 },
  s: { x: 0, y: 1 },
  w: { x: -1, y: 0 },
};

/** A place on a ship, in cells: how far along it toward the bow, and how far across it toward the starboard side. */
export interface OnShip {
  readonly u: number;
  readonly v: number;
}

/**
 * The hull of a ship over a stretch of the board, by the cells its side goes over: square across at the stern, straight
 * along either side, and drawn in from both to the bow, aslant over squares and along a line of them on hexes.
 */
export class ShipHull {
  /** The cells the side of the ship goes over. */
  readonly side: ReadonlySet<number>;
  /** The cells within it. */
  readonly within: ReadonlySet<number>;
  /** The way the bow looks, and the way starboard lies from it, across and down the board. */
  readonly ahead: MapSpot;
  readonly starboard: MapSpot;
  /** How many cells long and how many across it is, its sides among them. */
  readonly long: number;
  readonly across: number;
  /** How many cells from the stern its side is drawn in from. */
  readonly shoulder: number;
  private readonly lines: WallLines;

  constructor(
    private readonly box: CellBox,
    private readonly bow: Side,
    private readonly grid: CellGrid
  ) {
    this.ahead = WAYS[bow];
    this.starboard = { x: -this.ahead.y, y: this.ahead.x };
    const isLevel = this.ahead.y === 0;
    [this.long, this.across] = isLevel ? [box.width, box.height] : [box.height, box.width];
    const side = new Set<number>();
    const last = this.across - 1;
    const shoulders = this.bowCells(side);
    this.shoulder = Math.min(...shoulders);
    for (let j = 0; j <= last; j++) side.add(this.cellAt(0, j));
    shoulders.forEach((shoulder, at) => {
      for (let i = 0; i <= shoulder; i++) side.add(this.cellAt(i, at === 0 ? 0 : last));
    });
    this.side = side;
    const within = new Set([this.cellAt(1, Math.floor(last / 2))]);
    for (const cell of within) {
      for (const near of besideCell(grid, cell)) if (near >= 0 && !side.has(near)) within.add(near);
    }
    this.within = within;
    this.lines = wallLinesOf(grid, (cell) => (side.has(cell) ? 'ship_wall' : undefined));
  }

  /** The cell so many along from the stern and so many across from the port side. */
  private cellAt(i: number, j: number): number {
    const { col, row, width, height } = this.box;
    const spot = {
      e: [col + i, row + j],
      w: [col + width - 1 - i, row + height - 1 - j],
      s: [col + width - 1 - j, row + i],
      n: [col + j, row + height - 1 - i],
    }[this.bow];
    return cellIndexOf(this.grid, spot[0], spot[1]);
  }

  /** How many cells along from the stern a cell lies, and how many across from the port side. */
  private placeOf(cell: number): { readonly i: number; readonly j: number } {
    const { col, row, width, height } = this.box;
    const [x, y] = [(cell % this.grid.cols) - col, Math.floor(cell / this.grid.cols) - row];
    return {
      e: { i: x, j: y },
      w: { i: width - 1 - x, j: height - 1 - y },
      s: { i: y, j: width - 1 - x },
      n: { i: height - 1 - y, j: x },
    }[this.bow];
  }

  /** How many cells along from the stern a cell lies. */
  alongOf(cell: number): number {
    return this.placeOf(cell).i;
  }

  /**
   * Lays the sides of the bow from its very tip back to where the sides of the ship run straight; answers how far along
   * that is to port and to starboard.
   */
  private bowCells(side: Set<number>): number[] {
    const last = this.across - 1;
    const tip = this.long - 1;
    if (!isHexGrid(this.grid.type)) {
      const [port, starboard] = [Math.floor(last / 2), Math.ceil(last / 2)];
      const isPair = port !== starboard;
      return [
        { from: port, step: -1, edge: 0 },
        { from: starboard, step: 1, edge: last },
      ].map(({ from, step, edge }) => {
        let [i, j, isAlong] = [tip, from, isPair];
        side.add(this.cellAt(i, j));
        while (j !== edge) {
          if (isAlong) i--;
          else j += step;
          side.add(this.cellAt(i, j));
          isAlong = !isAlong;
        }
        return i - 1;
      });
    }
    const middle = (this.onShip(this.cellAt(0, 0)).v + this.onShip(this.cellAt(0, last)).v) / 2;
    const off = (j: number) => Math.abs(this.onShip(this.cellAt(tip, j)).v - middle);
    const from = Array.from({ length: this.across }, (_, j) => j).reduce((best, j) => (off(j) < off(best) ? j : best));
    const point = this.cellAt(tip, from);
    const shoulders = [
      { step: -1, edge: 0 },
      { step: 1, edge: last },
    ].map(({ step, edge }) => {
      let cell = point;
      while (this.placeOf(cell).j !== edge) {
        const at = this.onShip(cell);
        const back = besideCell(this.grid, cell).find((near) => {
          if (near < 0) return false;
          const to = this.onShip(near);
          return to.u < at.u - 0.1 && (to.v - at.v) * step > 0.1;
        });
        if (back === undefined) break;
        cell = back;
        side.add(cell);
      }
      return this.placeOf(cell).i;
    });
    // Where the two sides come to lie side by side before they meet, they are closed there, with no cell past it.
    const ends = besideCell(this.grid, point).filter((cell) => side.has(cell));
    if (!ends.some((cell) => besideCell(this.grid, cell).some((near) => ends.includes(near)))) side.add(point);
    return shoulders;
  }

  /** Where the middle of a cell lies on the ship. */
  onShip(cell: number): OnShip {
    return this.toShip(cellCenterOf(this.grid, cell));
  }

  /** Where the side of the ship runs in a cell of it. */
  sideAt(cell: number): OnShip {
    return this.toShip(this.lines.middleOf(cell));
  }

  private toShip({ x, y }: MapSpot): OnShip {
    const { ahead, starboard, grid } = this;
    return {
      u: (x * ahead.x + y * ahead.y) / grid.sizePx,
      v: (x * starboard.x + y * starboard.y) / grid.sizePx,
    };
  }

  /** The point of the board, in cells, a place on the ship is. */
  spotAt({ u, v }: OnShip): MapSpot {
    return {
      x: u * this.ahead.x + v * this.starboard.x,
      y: u * this.ahead.y + v * this.starboard.y,
    };
  }

  /** How far to port and to starboard its two sides run where they are straight. */
  readonly sides = (): { readonly port: number; readonly starboard: number } => {
    const at = Math.min(2, this.shoulder);
    return {
      port: this.sideAt(this.cellAt(at, 0)).v,
      starboard: this.sideAt(this.cellAt(at, this.across - 1)).v,
    };
  };

  /** The cells within it across from side to side, so many along from the stern. */
  acrossAt(along: number): number[] {
    return [...this.within].filter((cell) => this.alongOf(cell) === along);
  }
}
