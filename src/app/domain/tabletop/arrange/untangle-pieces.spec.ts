import { GameCharacter } from '@axe/domain/character/game-character';
import { piecesToShift, shiftSpotsFor } from '@axe/domain/tabletop/arrange/untangle-pieces';
import { cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { occupiedCells } from '@axe/domain/tabletop/move/occupied-cells';

const GRID_SIZE = 50;

describe('shifting overlapping pieces apart', () => {
  const grid = cellGridOf(10, 10, GRID_SIZE, GridType.SQUARE);
  const made: GameCharacter[] = [];
  const anyone = () => true;

  const piece = (name: string, col: number, row: number, size = 1) => {
    const character = GameCharacter.create(name, size, '');
    character.location = { name: 'table', x: col * GRID_SIZE, y: row * GRID_SIZE };
    made.push(character);
    return character;
  };

  afterEach(() => {
    for (const character of made.splice(0)) character.destroy();
  });

  it('keeps the first of three on one cell where it is and shifts the others to the cells beside it', () => {
    const first = piece('first', 4, 4);
    const second = piece('second', 4, 4);
    const third = piece('third', 4, 4);
    const lonely = piece('lonely', 8, 8);

    const shifting = piecesToShift(grid, GRID_SIZE, [first, second, third, lonely], anyone);
    expect(shifting).toEqual([second, third]);

    const taken = occupiedCells(grid, [first, lonely], '');
    const { spots, left } = shiftSpotsFor(grid, GRID_SIZE, shifting, taken);
    expect(left).toEqual([]);
    expect(spots.map((spot) => spot.character)).toEqual([second, third]);
    const cells = spots.map((spot) => spot.cell);
    expect(new Set(cells).size).toBe(2);
    for (const cell of cells) {
      expect(cell).not.toBe(cellIndexOf(grid, 4, 4));
      const col = cell % grid.cols;
      const row = Math.floor(cell / grid.cols);
      expect(Math.max(Math.abs(col - 4), Math.abs(row - 4))).toBe(1);
    }
  });

  it('keeps the larger of two where it is, whichever came first', () => {
    const small = piece('small', 3, 3);
    const large = piece('large', 2, 2, 2);

    expect(piecesToShift(grid, GRID_SIZE, [small, large], anyone)).toEqual([small]);
  });

  it('leaves alone two pieces on one cell at heights that do not cross', () => {
    const ground = piece('ground', 4, 4);
    const flying = piece('flying', 4, 4);
    flying.posZ = GRID_SIZE;

    expect(piecesToShift(grid, GRID_SIZE, [ground, flying], anyone)).toEqual([]);

    flying.posZ = GRID_SIZE / 2;
    expect(piecesToShift(grid, GRID_SIZE, [ground, flying], anyone)).toEqual([flying]);
  });

  it('leaves a piece this seat may not move where it stands, counting it as standing there for the rest', () => {
    const first = piece('first', 4, 4);
    const kept = piece('kept', 4, 4);
    const mine = piece('mine', 4, 4);

    expect(piecesToShift(grid, GRID_SIZE, [first, kept, mine], (one) => one !== kept)).toEqual([mine]);
  });

  it('answers a piece with no room within reach as left', () => {
    const tiny = cellGridOf(1, 1, GRID_SIZE, GridType.SQUARE);
    const first = piece('first', 0, 0);
    const second = piece('second', 0, 0);

    const result = shiftSpotsFor(tiny, GRID_SIZE, [second], occupiedCells(tiny, [first], ''));
    expect(result).toEqual({ spots: [], left: [second] });
  });
});
