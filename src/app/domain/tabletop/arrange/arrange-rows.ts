import { GameCharacter } from '@axe/domain/character/game-character';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellColRow, cellCount, CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GatherSpot, gatherSpotsAround, pieceCoverOn } from '@axe/domain/tabletop/move/gather-cells';
import { pieceCellOf, pieceCornerOn } from '@axe/domain/tabletop/move/piece-on-grid';

/** How many pieces one row of an arrangement holds before the next row begins. */
export const ARRANGE_ROW_LENGTH = 10;

export interface ArrangeOptions {
  /** How many pieces a row holds; {@link ARRANGE_ROW_LENGTH} where not given. */
  readonly rowLength?: number;
}

/** Where pieces go, and which found no room. */
export interface ArrangeResult {
  /** Where each piece that found room goes. */
  readonly spots: GatherSpot[];
  /** The pieces no room was found for, which stay where they are. */
  readonly left: GameCharacter[];
}

/** The row being filled: the grid row it starts on, the column the next piece may start at, and how far down it reaches. */
interface RowCursor {
  top: number;
  col: number;
  count: number;
  bottom: number;
}

/** Where a piece was found room in a row, and the cells it reaches to. */
interface RowRoom {
  readonly cell: number;
  readonly cover: readonly number[];
  readonly right: number;
  readonly bottom: number;
}

/**
 * Where each piece goes to stand in rows from one cell, the cell being the top left of the first.
 *
 * Pieces go one cell apart to the right, {@link ARRANGE_ROW_LENGTH} to a row. A piece several cells
 * across takes as many, and the next row starts under the deepest piece of the one before. Ground
 * already taken, by a piece standing there or a wall, is passed over, and a piece goes on in the
 * first room to the right of it; at the table's right edge the row ends there, however few it holds.
 * Each group starts a row of its own, one row left empty between groups, and an empty group is
 * passed over. A row runs along the grid's rows on every grid: straight on squares and on hexes
 * with a point on top, in a zigzag on hexes with a flat top, each hex touching the next by a side.
 *
 * Pieces past the table's foot are stood around the first cell, nearest first, as a party is
 * gathered; any that find no room even then are answered as left.
 */
export function arrangeSpotsFrom(
  grid: CellGrid,
  gridSize: number,
  start: number,
  groups: readonly (readonly GameCharacter[])[],
  taken: CellBits,
  options: ArrangeOptions = {}
): ArrangeResult {
  const pieces = groups.flat();
  const total = cellCount(grid);
  if (grid.sizePx <= 0 || gridSize <= 0 || total <= 0) return { spots: [], left: pieces };
  if (start < 0 || start >= total) return { spots: [], left: pieces };

  const rowLength = Math.max(1, Math.floor(options.rowLength ?? ARRANGE_ROW_LENGTH));
  const first = cellColRow(grid, start);
  const ground = taken.copy();
  const spots: GatherSpot[] = [];
  const over: GameCharacter[] = [];
  let row: RowCursor | null = null;

  for (const group of groups) {
    if (group.length === 0) continue;
    row = openRow(first.col, row ? row.bottom + 2 : first.row);
    for (const character of group) {
      const room = over.length > 0 ? null : roomInRows(grid, gridSize, character, row, ground, rowLength, first.col);
      if (!room) {
        over.push(character);
        continue;
      }
      for (const cell of room.cover) ground.set(cell);
      const corner = pieceCornerOn(grid, character, gridSize, room.cell);
      spots.push({ character, cell: room.cell, x: corner.x, y: corner.y });
    }
  }

  const nearest = over.length > 0 ? gatherSpotsAround(grid, gridSize, start, over, ground) : [];
  const placed = new Set(nearest.map((spot) => spot.character));
  return { spots: [...spots, ...nearest], left: over.filter((character) => !placed.has(character)) };
}

/**
 * Pieces in the order they stand on the table: by the row of the cell each stands on, top first,
 * then left to right along it; one off the grid after the rest, and those on one cell in the order
 * given.
 */
export function inBoardOrder<T extends GameCharacter>(grid: CellGrid, gridSize: number, pieces: readonly T[]): T[] {
  const keyed = pieces.map((piece) => {
    const cell = grid.sizePx > 0 ? pieceCellOf(grid, piece, gridSize) : -1;
    const at = cell >= 0 ? cellColRow(grid, cell) : { col: piece.location.x, row: Number.MAX_SAFE_INTEGER };
    return { piece, row: at.row, col: at.col };
  });
  keyed.sort((a, b) => a.row - b.row || a.col - b.col);
  return keyed.map((entry) => entry.piece);
}

function openRow(col: number, top: number): RowCursor {
  return { top, col, count: 0, bottom: top };
}

function roomInRows(
  grid: CellGrid,
  gridSize: number,
  character: GameCharacter,
  row: RowCursor,
  ground: CellBits,
  rowLength: number,
  firstCol: number
): RowRoom | null {
  while (row.top < grid.rows) {
    const room = row.count < rowLength ? roomInRow(grid, gridSize, character, row, ground) : null;
    if (room) {
      row.col = room.right + 1;
      row.count++;
      row.bottom = Math.max(row.bottom, room.bottom);
      return room;
    }
    const next = openRow(firstCol, row.bottom + 1);
    Object.assign(row, next);
  }
  return null;
}

/**
 * The first room in a row for a piece, from the row's next free column rightwards: a cell to stand
 * it on whose cover starts on the row's top and no further left than that column, lies whole on the
 * table and holds nothing.
 */
function roomInRow(
  grid: CellGrid,
  gridSize: number,
  character: GameCharacter,
  row: RowCursor,
  ground: CellBits
): RowRoom | null {
  const reach = Math.max(1, Math.ceil((Math.max(1, character.size) * gridSize) / grid.sizePx));
  for (let col = row.col; col < grid.cols + reach; col++) {
    for (let down = 0; down < reach; down++) {
      const cell = cellIndexOf(grid, col, row.top + down);
      if (cell < 0) continue;
      const room = coverIfFree(grid, gridSize, character, cell, ground);
      if (room && room.top === row.top && room.left >= row.col) return room;
    }
  }
  return null;
}

function coverIfFree(
  grid: CellGrid,
  gridSize: number,
  character: GameCharacter,
  cell: number,
  ground: CellBits
): (RowRoom & { readonly top: number; readonly left: number }) | null {
  const cover: number[] = [];
  pieceCoverOn(grid, gridSize, character, cell, (covering) => cover.push(covering));
  if (cover.length === 0 || cover.length !== wholeCoverOf(grid, gridSize, character, cell)) return null;
  if (cover.some((covering) => ground.get(covering))) return null;
  let top = Number.MAX_SAFE_INTEGER;
  let left = Number.MAX_SAFE_INTEGER;
  let right = -1;
  let bottom = -1;
  for (const covering of cover) {
    const { col, row } = cellColRow(grid, covering);
    top = Math.min(top, row);
    left = Math.min(left, col);
    right = Math.max(right, col);
    bottom = Math.max(bottom, row);
  }
  return { cell, cover, top, left, right, bottom };
}

/**
 * How many cells a piece covers standing in the middle of the grid on a cell placed like `cell`,
 * odd or even in its column and row as hexes are laid: as many as it covers anywhere the table's
 * edge does not cut it off.
 */
function wholeCoverOf(grid: CellGrid, gridSize: number, character: GameCharacter, cell: number): number {
  const at = cellColRow(grid, cell);
  const col = alike(Math.floor(grid.cols / 2), at.col, grid.cols);
  const row = alike(Math.floor(grid.rows / 2), at.row, grid.rows);
  let covered = 0;
  pieceCoverOn(grid, gridSize, character, cellIndexOf(grid, col, row), () => covered++);
  return covered;
}

/** The index nearest `middle` that is odd or even as `like` is, or `like` itself where there is none. */
function alike(middle: number, like: number, limit: number): number {
  if ((middle - like) % 2 === 0) return middle;
  return middle + 1 < limit ? middle + 1 : like;
}
