import { TestBed } from '@angular/core/testing';
import { ObjectStore } from '@axe/core/sync/object-store';
import { blockFaceOf, blockSideFacing, switchFaceCompass } from '@axe/domain/tabletop/board-switch/block-face';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { Terrain } from '@axe/domain/tabletop/terrain';

const GRID = 50;
const NORTHWARD = { x: 0, y: -1 };
const EASTWARD = { x: 1, y: 0 };
const SOUTHWARD = { x: 0, y: 1 };
const WESTWARD = { x: -1, y: 0 };

describe('the face of a block a switch is put on', () => {
  beforeEach(() => TestBed.configureTestingModule({}));

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function wall(width = 2, depth = 1): Terrain {
    const made = Terrain.create('壁', width, depth, 2, '', '');
    made.location = { name: 'table', x: 100, y: 100 } as never;
    return made;
  }

  it('names the sides of a square block as the block faces, its top, and its base as the whole of it', () => {
    const block = wall();

    expect([0, 1, 2, 3].map((side) => blockFaceOf(block, GRID, GridType.SQUARE, side))).toEqual(['n', 'e', 's', 'w']);
    expect(blockFaceOf(block, GRID, GridType.SQUARE, 'top')).toBe('top');
    expect(blockFaceOf(block, GRID, GridType.SQUARE, 'base')).toBe('');
    expect(blockFaceOf(block, GRID, GridType.SQUARE, undefined)).toBe('');
  });

  it('keeps the name of a side with the block when the block is turned', () => {
    const block = wall();
    block.rotate = 90;

    expect(blockFaceOf(block, GRID, GridType.SQUARE, 0)).toBe('n');
    expect(blockSideFacing(block, GRID, GridType.SQUARE, WESTWARD)).toBe('n');
    expect(blockSideFacing(block, GRID, GridType.SQUARE, NORTHWARD)).toBe('e');
    expect(blockSideFacing(block, GRID, GridType.SQUARE, SOUTHWARD)).toBe('w');
  });

  it('finds the side turned towards one looking at the block', () => {
    const block = wall();

    expect(blockSideFacing(block, GRID, GridType.SQUARE, NORTHWARD)).toBe('s');
    expect(blockSideFacing(block, GRID, GridType.SQUARE, EASTWARD)).toBe('w');
    expect(blockSideFacing(block, GRID, GridType.SQUARE, SOUTHWARD)).toBe('n');
    expect(blockSideFacing(block, GRID, GridType.SQUARE, { x: 0.2, y: -1 })).toBe('s');
    expect(blockSideFacing(block, GRID, GridType.SQUARE, { x: 0, y: 0 })).toBe('');
  });

  it('names the six sides of a hex block each its own, on either hex grid', () => {
    for (const gridType of [GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL]) {
      const block = wall(1, 1);
      const sides = [0, 1, 2, 3, 4, 5].map((side) => blockFaceOf(block, GRID, gridType, side));

      expect([...sides].sort()).toEqual(['h0', 'h1', 'h2', 'h3', 'h4', 'h5']);
    }
  });

  it('calls the sides of a hex block by the compass they face, which differs with how the hexes stand', () => {
    const flat = wall(1, 1);
    const pointed = wall(1, 1);

    const facedFlat = blockSideFacing(flat, GRID, GridType.HEX_VERTICAL, SOUTHWARD);
    const facedPointed = blockSideFacing(pointed, GRID, GridType.HEX_HORIZONTAL, WESTWARD);

    expect(switchFaceCompass(facedFlat, GridType.HEX_VERTICAL)).toBe('n');
    expect(switchFaceCompass(facedPointed, GridType.HEX_HORIZONTAL)).toBe('e');
    expect(switchFaceCompass('top', GridType.SQUARE)).toBe('top');
    expect(switchFaceCompass('w', GridType.SQUARE)).toBe('w');
    expect(switchFaceCompass('', GridType.SQUARE)).toBeNull();
  });

  it('gives a block stuck anywhere but the floor no faces, on a wall of the table or on a board', () => {
    for (const surface of ['north-wall', 'board-1']) {
      const block = wall();
      block.location = { name: 'table', x: 100, y: 100, surface } as never;

      expect(blockFaceOf(block, GRID, GridType.SQUARE, 0)).toBe('');
      expect(blockSideFacing(block, GRID, GridType.SQUARE, NORTHWARD)).toBe('');
    }
  });
});
