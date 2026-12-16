import { GameCharacter } from '@axe/domain/character/game-character';
import { type EntranceGround, entranceSpots } from '@axe/domain/tabletop/cast-place/entrance-spots';
import type { StageGround } from '@axe/domain/tabletop/cast-place/stage-ground';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCount, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/grid-type';

describe('entranceSpots', () => {
  const CELL = 50;
  const pieces: GameCharacter[] = [];
  const grid = cellGridOf(10, 8, CELL, GridType.SQUARE);

  function piece(size = 1): GameCharacter {
    const made = GameCharacter.create(`piece ${pieces.length}`, size, '');
    pieces.push(made);
    return made;
  }

  function ground(over: Partial<EntranceGround> = {}): EntranceGround {
    return { grid, cellPx: CELL, taken: new CellBits(cellCount(grid)), stages: [], onStages: 0, ...over };
  }

  function stage(col: number, row: number, width: number, height: number): StageGround {
    return { location: { x: col * CELL, y: row * CELL }, width, height, rotate: 0, posZ: 0 };
  }

  const middleOf = (col: number, row: number) => ({ x: (col + 0.5) * CELL, y: (row + 0.5) * CELL });
  const cellsOf = (spots: ReturnType<typeof entranceSpots>) => spots.map(({ x, y }) => [x / CELL, y / CELL]);

  afterEach(() => {
    for (const made of pieces.splice(0)) made.destroy();
  });

  it('gives each piece a free cell of its own, starting from the one asked for', () => {
    const taken = new CellBits(cellCount(grid));
    taken.set(3 * grid.cols + 4);

    const cells = cellsOf(entranceSpots(ground({ taken }), [piece(), piece(), piece()], middleOf(4, 3)));

    expect(new Set(cells.map(String)).size).toBe(3);
    expect(cells).not.toContainEqual([4, 3]);
    for (const [col, row] of cells) expect(Math.max(Math.abs(col - 4), Math.abs(row - 3))).toBe(1);
  });

  it('keeps to the stages where there are any, however far off the point asked for is', () => {
    const cells = cellsOf(entranceSpots(ground({ stages: [stage(6, 5, 2, 1)] }), [piece(), piece()], middleOf(0, 0)));

    expect(cells.map(String).sort()).toEqual(['6,5', '7,5']);
  });

  it('sets one with no room left on the stage all the same, over those on it in turn', () => {
    const taken = new CellBits(cellCount(grid));
    taken.set(5 * grid.cols + 6);

    const cells = cellsOf(
      entranceSpots(ground({ taken, stages: [stage(6, 5, 2, 1)], onStages: 1 }), [piece(), piece()], middleOf(6, 5))
    );

    expect(cells).toEqual([
      [7, 5],
      [6, 5],
    ]);
  });

  it('sets a piece at the point itself where no cell of the table is free', () => {
    const taken = new CellBits(cellCount(grid));
    for (let cell = 0; cell < cellCount(grid); cell++) taken.set(cell);

    expect(cellsOf(entranceSpots(ground({ taken }), [piece()], middleOf(4, 3)))).toEqual([[4, 3]]);
  });
});
