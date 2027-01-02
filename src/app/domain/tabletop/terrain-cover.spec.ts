import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCount, cellGridOf, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { storeyTold } from '@axe/domain/tabletop/storeys/storey-tag';
import { Terrain } from '@axe/domain/tabletop/terrain';
import {
  brightestCleared,
  CoverLighting,
  terrainCoverOf,
  terrainFootprintOf,
} from '@axe/domain/tabletop/terrain-cover';
import { SceneViewer, VisionScene } from '@axe/domain/tabletop/vision-scene';

const GRID = cellGridOf(10, 10, 50, GridType.SQUARE);

/** No scene at all: every cell comes out as bright as the bare table, which is full brightness. */
const UNLIT: CoverLighting = {
  scene: null,
  seenScene: () => null,
  viewer: { userId: 'u', isGameMaster: false, visionOwnerIds: [], partyIds: [] } as SceneViewer,
  blocking: null,
  visible: null,
  litExplored: null,
};

describe('the cover of a terrain', () => {
  it('tells the cells the party has reached from the rest', () => {
    const explored = new CellBits(cellCount(GRID));
    explored.set(cellIndexAt(GRID, 125, 125));

    const cover = terrainCoverOf(UNLIT, GRID, explored, { x: 100, y: 100, rotate: 0, cols: 2, rows: 1 });

    expect(cover).toEqual(expect.objectContaining({ cols: 2, rows: 1, cleared: [true, false], brightness: [1, 1] }));
  });

  it('reads how brightly the cells are lit no sooner than that is asked, and once', () => {
    const scene = { lights: [], darknessLevel: 0.5, walls: [] } as unknown as VisionScene;
    const seenScene = vi.fn(() => null);
    const roof = { x: 100, y: 100, rotate: 0, cols: 1, rows: 1 };
    const cover = terrainCoverOf({ ...UNLIT, scene, seenScene }, GRID, null, roof, 50);

    expect([cover.cleared, seenScene.mock.calls.length]).toEqual([[true], 0]);
    const lit = cover.brightness;
    expect(lit).toHaveLength(1);
    expect(cover.brightness).toBe(lit);
    expect(seenScene).toHaveBeenCalledTimes(1);
  });

  it('counts every cell as reached where there is no record of what was', () => {
    const cover = terrainCoverOf(UNLIT, GRID, null, { x: 100, y: 100, rotate: 0, cols: 2, rows: 2 });

    expect(cover.cleared).toEqual([true, true, true, true]);
  });

  it('counts the part of a block hanging over the edge of the table as reached', () => {
    const explored = new CellBits(cellCount(GRID));

    const cover = terrainCoverOf(UNLIT, GRID, explored, { x: 450, y: 100, rotate: 0, cols: 2, rows: 1 });

    expect(cover.cleared).toEqual([false, true]);
  });

  it('is read in as many whole cells as a block comes to, and for what a stair leaves of a cell in that cell', () => {
    const wall = Terrain.create('wall', 2, 0.6, 2, '', '');
    wall.location = { name: 'table', x: 100, y: 150 };
    expect(terrainFootprintOf(wall, 50)).toEqual({ x: 100, y: 150, rotate: 0, cols: 2, rows: 1 });

    // The last tenth of the third cell of a row, of which a cell laid out from its corner would reach into the next.
    const piece = Terrain.create('floor', 0.1, 1, 0.25, '', '');
    piece.location = { name: 'table', x: 145, y: 100 };
    const cut = [
      { x: 0, y: 0 },
      { x: 0.1, y: 0 },
      { x: 0.1, y: 1 },
      { x: 0, y: 1 },
    ];
    piece.storey = storeyTold(2, { cols: 10, rows: 10, cut });
    const explored = new CellBits(cellCount(GRID));
    explored.set(cellIndexAt(GRID, 125, 125));
    expect(terrainCoverOf(UNLIT, GRID, explored, terrainFootprintOf(piece, 50)).cleared).toEqual([true]);
  });

  it('is as bright as the brightest cell the party has reached', () => {
    expect(brightestCleared({ cols: 3, rows: 1, cleared: [true, false, true], brightness: [0.2, 0.9, 0.5] })).toBe(0.5);
    expect(brightestCleared({ cols: 1, rows: 1, cleared: [false], brightness: [0.9] })).toBe(0);
  });
});
