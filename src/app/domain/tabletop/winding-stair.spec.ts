import { cellCenterOf, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { FLAT_GROUND } from '@axe/domain/tabletop/ground/ground-surface';
import { blockedByTerrain } from '@axe/domain/tabletop/move/blocked-cells';
import { deckLevelsOn, GROUND_LEVEL } from '@axe/domain/tabletop/move/deck-levels';
import { footingHeightAt, walkedHeightAt } from '@axe/domain/tabletop/move/landing-height';
import { Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';
import { terrainTopPxAt } from '@axe/domain/tabletop/terrain-slope-surface';
import { isInPost, SPIRAL_STAIR, windsUp } from '@axe/domain/tabletop/winding-stair';

const CELL = 50;

/** A stair two cells high that winds about a point, come onto from the side it is turned to, which is the south as made. */
function stairAbout(x: number, y: number, turn = 0, storey = 1): Terrain {
  const stair = Terrain.create('stair', 2.5, 2.5, 2, '', '');
  stair.mode = TerrainViewState.FLOOR;
  stair.modelIdentifier = SPIRAL_STAIR;
  stair.location = { name: 'table', x: x - 1.25 * CELL, y: y - 1.25 * CELL };
  stair.rotate = turn;
  stair.altitude = (storey - 1) * 2;
  if (storey > 1) stair.storey = `${storey}`;
  return stair;
}

describe('a stair that winds round a post', () => {
  it('is told by its model', () => {
    expect(windsUp(stairAbout(200, 200))).toBe(true);
    const block = stairAbout(200, 200);
    block.modelIdentifier = 'prop_crate';
    expect(windsUp(block)).toBe(false);
  });

  it('is stood on as high as the tread is there, going up clockwise from where it is come onto', () => {
    for (const turn of [0, 90, 180, 270]) {
      const stair = stairAbout(200, 200, turn);
      const heights = [0, 45, 135, 225, 315].map((round) => {
        const angle = ((90 + turn + round) * Math.PI) / 180;
        return terrainTopPxAt(stair, CELL, GridType.SQUARE, 200 + Math.cos(angle) * 35, 200 + Math.sin(angle) * 35);
      });
      expect(heights.map((height) => Math.round((height / CELL) * 100) / 100)).toEqual([2, 0.25, 0.75, 1.25, 1.75]);
    }
  });

  it('is walked up tread by tread, and under where it has gone high enough for that', () => {
    const stair = stairAbout(200, 200, 90);
    // Come onto from the west: up by the north-west, the north-east and the south-east to the south-west.
    const spots = [
      [175, 175],
      [225, 175],
      [225, 225],
      [175, 225],
    ];
    let at = 0;
    const climbed = spots.map(([x, y]) => (at = walkedHeightAt([stair], CELL, x, y, GridType.SQUARE, at)));
    expect(climbed).toEqual([0.25, 0.75, 1.25, 1.75].map((height) => height * CELL));
    expect(walkedHeightAt([stair], CELL, 175, 225, GridType.SQUARE, 0)).toBe(0);
    expect(footingHeightAt([stair], CELL, 175, 225, GridType.SQUARE, 0)).toBe(0);
  });

  it('goes on from storey to storey, every tread of it a level of the cell it is over', () => {
    const grid = cellGridOf(8, 8, CELL, GridType.SQUARE);
    const levels = deckLevelsOn(
      grid,
      CELL,
      [stairAbout(200, 200, 90), stairAbout(200, 200, 90, 2)],
      FLAT_GROUND,
      null
    )!;
    const way = [
      [3, 3],
      [4, 3],
      [4, 4],
      [3, 4],
    ].map(([col, row]) => cellIndexOf(grid, col, row));
    let [cell, level] = [cellIndexOf(grid, 2, 3), GROUND_LEVEL];
    const climbed = [...way, ...way].map((next) => {
      level = levels.onto(next, cell, level);
      cell = next;
      return levels.heightOf(cell, level) / CELL;
    });
    expect(climbed).toEqual([0.25, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75]);
    // It is gone under to its lowest tread, and that one is not gone under at all.
    expect(levels.onto(way[3], cellIndexOf(grid, 2, 4), GROUND_LEVEL)).toBe(GROUND_LEVEL);
    expect(levels.onto(way[2], way[3], GROUND_LEVEL)).toBe(-1);
    expect(levels.levelFrom(way[0], 0)).toBe(1);
  });

  it('shuts the cell its post stands in the middle of, and none where that stands between cells', () => {
    for (const type of [GridType.SQUARE, GridType.HEX_VERTICAL]) {
      const grid = cellGridOf(8, 8, CELL, type);
      const cell = cellIndexOf(grid, 4, 4);
      const { x, y } = cellCenterOf(grid, cell);
      const stair = stairAbout(x, y);
      expect(isInPost(stair, CELL, x, y)).toBe(true);
      expect(blockedByTerrain(grid, [stair]).get(cell)).toBe(true);
    }
    const grid = cellGridOf(8, 8, CELL, GridType.SQUARE);
    expect(blockedByTerrain(grid, [stairAbout(200, 200)]).isEmpty).toBe(true);
  });
});
