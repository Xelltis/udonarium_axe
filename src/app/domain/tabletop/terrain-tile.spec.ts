import { MAX_TILE_CELLS, readTileCells, terrainTileOf, tilePhaseOf } from '@axe/domain/tabletop/terrain-tile';
import { describe, expect, it } from 'vitest';

describe('readTileCells', () => {
  it('reads a whole number of cells from one to the most a tile may span', () => {
    expect(readTileCells(3)).toBe(3);
    expect(readTileCells('2')).toBe(2);
    expect(readTileCells(2.4)).toBe(2);
    expect(readTileCells(0)).toBe(1);
    expect(readTileCells(-4)).toBe(1);
    expect(readTileCells(40)).toBe(MAX_TILE_CELLS);
  });

  it('reads one cell where the field holds no number, an empty one included', () => {
    expect(readTileCells('')).toBe(1);
    expect(readTileCells(' ')).toBe(1);
    expect(readTileCells('wide')).toBe(1);
    expect(readTileCells(undefined)).toBe(1);
    expect(readTileCells(Number.NaN)).toBe(1);
  });
});

describe('terrainTileOf', () => {
  it('lays a tile as many cells across and up as the block asks', () => {
    expect(terrainTileOf({ isTiledTexture: true, tileCellsWide: 2, tileCellsHigh: 3 }, 50)).toEqual({
      acrossPx: 100,
      upPx: 150,
    });
  });

  it('lays a tile a cell square for a block saved before it could ask', () => {
    expect(terrainTileOf({ isTiledTexture: true, tileCellsWide: '', tileCellsHigh: undefined }, 50)).toEqual({
      acrossPx: 50,
      upPx: 50,
    });
  });

  it('lays no tile where the block stretches its picture', () => {
    expect(terrainTileOf({ isTiledTexture: false, tileCellsWide: 2, tileCellsHigh: 2 }, 50)).toBeNull();
  });
});

describe('tilePhaseOf', () => {
  it('starts a face as far into a tile as the whole cells before it leave over', () => {
    expect(tilePhaseOf(0, 50, 100)).toBe(0);
    expect(tilePhaseOf(50, 50, 100)).toBe(0.5);
    expect(tilePhaseOf(100, 50, 100)).toBe(0);
    expect(tilePhaseOf(-50, 50, 100)).toBe(0.5);
    expect(tilePhaseOf(100, 50, 150)).toBeCloseTo(2 / 3, 9);
  });

  it('leaves a picture tiled a cell to a tile where it always was, wherever the face starts', () => {
    expect(tilePhaseOf(75, 50, 50)).toBe(0);
    expect(tilePhaseOf(125, 50, 50)).toBe(0);
  });
});
