import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { cellsAbout, cellsAlong, DEFAULT_STREWING, laidInCell, strewnInCell } from '@axe/domain/map-editor/thing-strew';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';

const GRID = cellGridOf(20, 15, 50, GridType.SQUARE);
const OAK = bundledThing(placeableModelOf('tree_oak')!, 'オーク');

/** A stream of numbers given beforehand. */
const given =
  (...numbers: number[]) =>
  () =>
    numbers.shift() ?? 0.5;

describe('laying things along the way of a hand', () => {
  it('comes over every cell on a straight way, each once, and none off the board', () => {
    const keys = cellsAlong({ x: 0.5, y: 0.5 }, { x: 4.2, y: 0.6 }, GRID).map(({ key }) => key);
    expect(keys).toEqual(['0,0', '1,0', '2,0', '3,0', '4,0']);
    expect(cellsAlong({ x: 19.5, y: 0.5 }, { x: 30, y: 0.5 }, GRID).map(({ key }) => key)).toEqual(['19,0']);
  });

  it('reaches as far round the hand as it is told, and always the cell under it', () => {
    expect(cellsAbout({ x: 5.5, y: 5.5 }, 0.4, GRID).map(({ key }) => key)).toEqual(['5,5']);
    expect(cellsAbout({ x: 5.5, y: 5.5 }, 1, GRID)).toHaveLength(5);
    expect(cellsAbout({ x: 0.5, y: 0.5 }, 1, GRID)).toHaveLength(3);
    expect(cellsAbout({ x: 3, y: 3 }, 1.2, cellGridOf(20, 15, 50, GridType.HEX_VERTICAL)).length).toBeGreaterThan(2);
  });

  it('stands a thing in the middle of its cell, and one two cells wide over the line between two', () => {
    expect(laidInCell({ ...OAK, width: 1, depth: 1 }, { x: 3.5, y: 2.5 }, 'a')).toMatchObject({ x: 3.5, y: 2.5 });
    expect(laidInCell({ ...OAK, width: 2, depth: 1 }, { x: 3.5, y: 2.5 }, 'a')).toMatchObject({ x: 4, y: 2.5 });
    expect(laidInCell({ ...OAK, width: 2, depth: 1, turn: 90 }, { x: 3.5, y: 2.5 }, 'a')).toMatchObject({
      x: 3.5,
      y: 3,
    });
  });
});

describe('strewnInCell()', () => {
  it('leaves a share of the cells empty, and stands the rest a little off, larger or smaller, and turned', () => {
    const cell = { x: 3.5, y: 2.5 };
    expect(strewnInCell(OAK, cell, DEFAULT_STREWING, given(0.9), 'a')).toBeNull();
    // After the lot come the size, how far it stands off either way, and the turn.
    const oak = strewnInCell(OAK, cell, DEFAULT_STREWING, given(0.1, 1, 1, 0, 0.25), 'a')!;
    expect(oak.x).toBeCloseTo(3.8);
    expect(oak.y).toBeCloseTo(2.2);
    expect(oak.width).toBeCloseTo(OAK.width * (1 + DEFAULT_STREWING.jitter));
    expect(oak.look.height).toBeCloseTo(OAK.look.height * (1 + DEFAULT_STREWING.jitter));
    expect(oak.turn).toBe(90);
  });

  it('turns none where they are all to face one way', () => {
    const still = { ...DEFAULT_STREWING, turns: false, density: 1, jitter: 0 };
    expect(strewnInCell({ ...OAK, turn: 45 }, { x: 1, y: 1 }, still, Math.random, 'a')).toMatchObject({
      turn: 45,
      width: OAK.width,
    });
  });
});
