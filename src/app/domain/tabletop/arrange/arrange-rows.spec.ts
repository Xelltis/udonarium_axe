import { GameCharacter } from '@axe/domain/character/game-character';
import { ArrangeResult, arrangeSpotsFrom, inBoardOrder } from '@axe/domain/tabletop/arrange/arrange-rows';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellColRow, cellCount, CellGrid, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { pieceCoverOn } from '@axe/domain/tabletop/move/gather-cells';
import { moveGridOf } from '@axe/domain/tabletop/move/move-grid';
import { moveNeighboursOf } from '@axe/domain/tabletop/move/move-neighbours';

const GRID_SIZE = 50;

describe('arrangeSpotsFrom', () => {
  const made: GameCharacter[] = [];

  const piece = (name: string, size = 1, at = { x: 0, y: 0 }) => {
    const character = GameCharacter.create(name, size, '');
    character.location = { name: 'table', x: at.x, y: at.y };
    made.push(character);
    return character;
  };
  const pieces = (count: number, size = 1) => Array.from({ length: count }, (_, i) => piece(`p${i}`, size));
  const nothingTaken = (grid: CellGrid) => new CellBits(cellCount(grid));
  const cellsOf = (grid: CellGrid, result: ArrangeResult) =>
    result.spots.map((spot) => {
      const { col, row } = cellColRow(grid, spot.cell);
      return [col, row];
    });

  afterEach(() => {
    for (const character of made.splice(0)) character.destroy();
  });

  describe('on squares', () => {
    const grid = cellGridOf(20, 10, GRID_SIZE, GridType.SQUARE);

    it('lines the pieces up to the right of the cell pressed, a cell apart, in the order given', () => {
      const party = pieces(5);
      const result = arrangeSpotsFrom(grid, GRID_SIZE, cellIndexOf(grid, 2, 3), [party], nothingTaken(grid));

      expect(cellsOf(grid, result)).toEqual([
        [2, 3],
        [3, 3],
        [4, 3],
        [5, 3],
        [6, 3],
      ]);
      expect(result.spots.map((spot) => spot.character)).toEqual(party);
      expect(result.spots[0]).toMatchObject({ x: 100, y: 150 });
      expect(result.left).toEqual([]);
    });

    it('starts a new row under the first after ten', () => {
      const result = arrangeSpotsFrom(grid, GRID_SIZE, cellIndexOf(grid, 2, 3), [pieces(12)], nothingTaken(grid));

      const rows = cellsOf(grid, result).map(([, row]) => row);
      expect(rows.filter((row) => row === 3).length).toBe(10);
      expect(cellsOf(grid, result).slice(10)).toEqual([
        [2, 4],
        [3, 4],
      ]);
    });

    it('passes over ground already taken and goes on to the right of it', () => {
      const taken = nothingTaken(grid);
      taken.set(cellIndexOf(grid, 4, 3));
      taken.set(cellIndexOf(grid, 5, 3));
      const result = arrangeSpotsFrom(grid, GRID_SIZE, cellIndexOf(grid, 2, 3), [pieces(4)], taken);

      expect(cellsOf(grid, result)).toEqual([
        [2, 3],
        [3, 3],
        [6, 3],
        [7, 3],
      ]);
    });

    it('gives a piece two cells across both, and starts the next row under it', () => {
      const party = [piece('small'), piece('large', 2), piece('small too'), piece('next row')];
      const result = arrangeSpotsFrom(grid, GRID_SIZE, cellIndexOf(grid, 0, 0), [party], nothingTaken(grid), {
        rowLength: 3,
      });

      expect(cellsOf(grid, result)).toEqual([
        [0, 0],
        [1, 0],
        [3, 0],
        [0, 2],
      ]);
      expectNoOverlap(grid, result);
    });

    it('stands a piece three cells across on its middle, its top left on the row', () => {
      const party = [piece('small'), piece('huge', 3), piece('small too')];
      const result = arrangeSpotsFrom(grid, GRID_SIZE, cellIndexOf(grid, 0, 0), [party], nothingTaken(grid));

      expect(cellsOf(grid, result)).toEqual([
        [0, 0],
        [2, 1],
        [4, 0],
      ]);
      expect(result.spots[1]).toMatchObject({ x: 50, y: 0 });
      expectNoOverlap(grid, result);
    });

    it('ends a row at the right edge of the table however few it holds', () => {
      const result = arrangeSpotsFrom(grid, GRID_SIZE, cellIndexOf(grid, 17, 0), [pieces(4)], nothingTaken(grid));

      expect(cellsOf(grid, result)).toEqual([
        [17, 0],
        [18, 0],
        [19, 0],
        [17, 1],
      ]);
    });

    it('hangs no piece over the right edge, taking it to the next row instead', () => {
      const result = arrangeSpotsFrom(
        grid,
        GRID_SIZE,
        cellIndexOf(grid, 18, 0),
        [[piece('small'), piece('large', 2)]],
        nothingTaken(grid)
      );

      expect(cellsOf(grid, result)).toEqual([
        [18, 0],
        [18, 1],
      ]);
    });

    it('starts each group on a row of its own, a row left empty between them, and passes over an empty one', () => {
      const first = pieces(2);
      const second = [piece('third')];
      const result = arrangeSpotsFrom(
        grid,
        GRID_SIZE,
        cellIndexOf(grid, 1, 1),
        [first, [], second],
        nothingTaken(grid)
      );

      expect(cellsOf(grid, result)).toEqual([
        [1, 1],
        [2, 1],
        [1, 3],
      ]);
    });

    it('stands the pieces past the foot of the table around the cell pressed, and leaves those with no room', () => {
      const small = cellGridOf(4, 2, GRID_SIZE, GridType.SQUARE);
      const party = pieces(7);
      const result = arrangeSpotsFrom(small, GRID_SIZE, cellIndexOf(small, 2, 0), [party], nothingTaken(small));

      expect(cellsOf(small, result).slice(0, 4)).toEqual([
        [2, 0],
        [3, 0],
        [2, 1],
        [3, 1],
      ]);
      expect(cellsOf(small, result).slice(4)).toHaveLength(3);
      expect(cellsOf(small, result).every(([col]) => col >= 0)).toBe(true);
      expect(result.left).toEqual([]);

      const crowd = pieces(9);
      const crowded = arrangeSpotsFrom(small, GRID_SIZE, cellIndexOf(small, 2, 0), [crowd], nothingTaken(small));
      expect(crowded.spots).toHaveLength(8);
      expect(crowded.left).toEqual([crowd[8]]);
    });

    it('answers every piece as left for a cell off the table', () => {
      const party = pieces(2);
      expect(arrangeSpotsFrom(grid, GRID_SIZE, -1, [party], nothingTaken(grid))).toEqual({ spots: [], left: party });
    });
  });

  it('lines pieces up a square apart on a table counting several cells as one square', () => {
    const grid = moveGridOf({ width: 12, height: 8, gridSize: GRID_SIZE, gridType: GridType.SQUARE, squareSpan: 2 });
    const result = arrangeSpotsFrom(grid, GRID_SIZE, cellIndexOf(grid, 1, 1), [pieces(3)], nothingTaken(grid));

    expect(cellsOf(grid, result)).toEqual([
      [1, 1],
      [2, 1],
      [3, 1],
    ]);
  });

  for (const [shape, type] of [
    ['a point', GridType.HEX_HORIZONTAL],
    ['a flat side', GridType.HEX_VERTICAL],
  ] as const) {
    it(`lines pieces up along a row of hexes with ${shape} on top, each touching the next by a side`, () => {
      const grid = cellGridOf(12, 8, GRID_SIZE, type);
      const result = arrangeSpotsFrom(grid, GRID_SIZE, cellIndexOf(grid, 1, 2), [pieces(5)], nothingTaken(grid));

      expect(cellsOf(grid, result)).toEqual([
        [1, 2],
        [2, 2],
        [3, 2],
        [4, 2],
        [5, 2],
      ]);
      for (let i = 1; i < result.spots.length; i++) {
        expect(moveNeighboursOf(grid, result.spots[i - 1].cell)).toContain(result.spots[i].cell);
      }
    });
  }

  function expectNoOverlap(grid: CellGrid, result: ArrangeResult): void {
    const seen = new Set<number>();
    for (const spot of result.spots) {
      pieceCoverOn(grid, GRID_SIZE, spot.character, spot.cell, (cell) => {
        expect(seen.has(cell)).toBe(false);
        seen.add(cell);
      });
    }
  }
});

describe('inBoardOrder', () => {
  const grid = cellGridOf(10, 10, GRID_SIZE, GridType.SQUARE);
  const made: GameCharacter[] = [];

  const piece = (name: string, col: number, row: number) => {
    const character = GameCharacter.create(name, 1, '');
    character.location = { name: 'table', x: col * GRID_SIZE, y: row * GRID_SIZE };
    made.push(character);
    return character;
  };

  afterEach(() => {
    for (const character of made.splice(0)) character.destroy();
  });

  it('puts the pieces in the order they stand, the top row first and each row left to right', () => {
    const low = piece('low', 1, 5);
    const right = piece('right', 7, 2);
    const left = piece('left', 3, 2);
    const off = piece('off', 30, 0);

    expect(inBoardOrder(grid, GRID_SIZE, [low, off, right, left]).map((one) => one.name)).toEqual([
      'left',
      'right',
      'low',
      'off',
    ]);
  });
});
