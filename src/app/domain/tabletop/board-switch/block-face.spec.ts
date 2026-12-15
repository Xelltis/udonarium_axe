import { TestBed } from '@angular/core/testing';
import { ObjectStore } from '@axe/core/sync/object-store';
import {
  blockFaceOf,
  blockFacePlanes,
  blockSideFacing,
  switchFaceCompass,
} from '@axe/domain/tabletop/board-switch/block-face';
import { SwitchFace } from '@axe/domain/tabletop/board-switch/switch-face';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { terrainPickShape } from '@axe/domain/tabletop/pick/terrain-pick';
import { Terrain } from '@axe/domain/tabletop/terrain';

const GRID = 50;
const NORTHWARD = { x: 0, y: -1 };
const EASTWARD = { x: 1, y: 0 };
const SOUTHWARD = { x: 0, y: 1 };
const WESTWARD = { x: -1, y: 0 };

/** A way to a thousandth, with no nought below nought, to be compared as written. */
function roughly(way: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
  const round = (value: number) => Math.round(value * 1000) / 1000 + 0;
  return { x: round(way.x), y: round(way.y), z: round(way.z) };
}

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
      expect(blockFacePlanes(block, GRID, GridType.SQUARE, terrainPickShape(block, GRID, GridType.SQUARE)).size).toBe(
        0
      );
    }
  });

  it('finds the middle of the top of a block and of each side half way up, where the block stands', () => {
    const block = wall();
    block.altitude = 1;

    const planes = blockFacePlanes(block, GRID, GridType.SQUARE, terrainPickShape(block, GRID, GridType.SQUARE, 10));

    expect(Object.fromEntries([...planes].map(([face, plane]) => [face, plane.middle]))).toEqual({
      top: { x: 150, y: 125, z: 160 },
      n: { x: 150, y: 100, z: 110 },
      e: { x: 200, y: 125, z: 110 },
      s: { x: 150, y: 150, z: 110 },
      w: { x: 100, y: 125, z: 110 },
    });
  });

  it('has each face look out of the block, its corners running round it from the base to the top', () => {
    const block = wall();
    block.altitude = 1;

    const planes = blockFacePlanes(block, GRID, GridType.SQUARE, terrainPickShape(block, GRID, GridType.SQUARE, 10));
    const cornersOf = (face: SwitchFace) =>
      planes
        .get(face)!
        .corners.map(({ x, y, z }) => `${x},${y},${z}`)
        .sort();

    expect(Object.fromEntries([...planes].map(([face, plane]) => [face, roughly(plane.outward)]))).toEqual({
      top: { x: 0, y: 0, z: 1 },
      n: { x: 0, y: -1, z: 0 },
      e: { x: 1, y: 0, z: 0 },
      s: { x: 0, y: 1, z: 0 },
      w: { x: -1, y: 0, z: 0 },
    });
    expect(cornersOf('top')).toEqual(['100,100,160', '100,150,160', '200,100,160', '200,150,160']);
    expect(cornersOf('n')).toEqual(['100,100,160', '100,100,60', '200,100,160', '200,100,60']);
    expect(cornersOf('e')).toEqual(['200,100,160', '200,100,60', '200,150,160', '200,150,60']);
  });

  it('has each side look out of the block whichever way round the outline of its solid runs', () => {
    const block = wall();
    const solid = terrainPickShape(block, GRID, GridType.SQUARE);
    const reversed = { ...solid, outline: [...solid.outline].reverse() };

    for (const shape of [solid, reversed]) {
      const planes = blockFacePlanes(block, GRID, GridType.SQUARE, shape);
      const centre = planes.get('top')!.middle;
      for (const [face, plane] of planes) {
        if (face === 'top') continue;
        expect(
          (plane.middle.x - centre.x) * plane.outward.x + (plane.middle.y - centre.y) * plane.outward.y
        ).toBeGreaterThan(0);
      }
    }
  });

  it('keeps each face with its side when the block is turned, and finds six on a hex block', () => {
    const block = wall();
    block.rotate = 90;

    const turned = blockFacePlanes(block, GRID, GridType.SQUARE, terrainPickShape(block, GRID, GridType.SQUARE));

    expect(turned.get('n')?.middle).toMatchObject({ x: 175, y: 125 });
    expect(roughly(turned.get('n')!.outward)).toEqual({ x: 1, y: 0, z: 0 });
    expect(turned.get('w')?.middle).toMatchObject({ x: 150, y: 75 });
    expect(roughly(turned.get('w')!.outward)).toEqual({ x: 0, y: -1, z: 0 });

    const hex = wall(1, 1);
    const sides = blockFacePlanes(hex, GRID, GridType.HEX_VERTICAL, terrainPickShape(hex, GRID, GridType.HEX_VERTICAL));
    expect([...sides.keys()].sort()).toEqual(['h0', 'h1', 'h2', 'h3', 'h4', 'h5', 'top']);
    const centre = sides.get('top')!.middle;
    for (const [face, plane] of sides) {
      if (face === 'top') continue;
      const away = (plane.middle.x - centre.x) * plane.outward.x + (plane.middle.y - centre.y) * plane.outward.y;
      expect(Math.hypot(plane.outward.x, plane.outward.y)).toBeCloseTo(1);
      expect(away).toBeGreaterThan(0);
    }
  });
});
