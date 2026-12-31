import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCount, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { computeVisibleCellsFor } from '@axe/domain/tabletop/fog/visible-cells';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { FLAT_GROUND } from '@axe/domain/tabletop/ground/ground-surface';
import { SegmentIndexes } from '@axe/domain/tabletop/los/segment-index';
import { EyeStoreys } from '@axe/domain/tabletop/storeys/eye-storeys';
import { storeyFloorsAmong } from '@axe/domain/tabletop/storeys/floor-between';
import type { SceneVisionSource, VisionScene } from '@axe/domain/tabletop/vision-scene';
import { collectSegments, type SceneBlock } from '@axe/domain/tabletop/vision-scene-standing';
import { VisionType } from '@axe/domain/tabletop/vision-types';

const CELL = 50;
const COLS = 8;
const GRID = cellGridOf(COLS, 4, CELL, GridType.SQUARE);

/** A wall one cell across the whole of the board down, on the ground or on the storey over it. */
function wallAt(col: number, storey = ''): SceneBlock {
  return {
    location: { x: col * CELL, y: 0, surface: 'floor' },
    ...{ width: 1, depth: 4, height: 2, altitude: storey ? 2 : 0, posZ: 0, rotate: 0 },
    ...{ hasWall: true, blocksSightNow: true, blocksLightNow: true, lightEnabled: false, storey },
  };
}

/** A storey over the left six columns of the board, the second and the third open. */
const FLOORS = storeyFloorsAmong([
  { storey: 2, topPx: 100, footPx: 87.5, minX: 0, minY: 0, maxX: CELL, maxY: 4 * CELL },
  { storey: 2, topPx: 100, footPx: 87.5, minX: 3 * CELL, minY: 0, maxX: 6 * CELL, maxY: 4 * CELL },
]);

function eyeAt(col: number, z: number): SceneVisionSource {
  const at = { x: (col + 0.5) * CELL, y: 1.5 * CELL, z };
  return { ...at, type: VisionType.NORMAL, rangePx: 0, owner: 'p', sourceId: 'eye', direction: 0, lobes: ALL_ROUND };
}

const ALL_ROUND = [{ direction: 0, angle: 360, rangeScale: 1 }];

function told(cells: CellBits): number[] {
  return Array.from({ length: cellCount(GRID) }, (_, cell) => cell).filter((cell) => cells.get(cell));
}

/** The columns of the second row an eye reaches. */
function columnsSeen(blocks: readonly SceneBlock[], eye: SceneVisionSource): { seen: number[]; by: number[][] } {
  const eyes = new EyeStoreys({ floors: FLOORS, grid: GRID, blocks, ground: FLAT_GROUND, heights: null });
  const table = { wallHeight: 0, terrains: blocks, ambiences: [] };
  const walls = { showNorthWall: false, showSouthWall: false, showWestWall: false, showEastWall: false };
  const { sight, light } = collectSegments({ ...table, ...walls }, CELL, COLS * CELL, 4 * CELL);
  const scene = {
    ...{ darknessEnabled: false, fogEnabled: true, darknessLevel: 1, ambientColor: '', globalIllumination: 0 },
    ...{ gridSize: CELL, widthPx: COLS * CELL, heightPx: 4 * CELL, lights: [], visionSources: [eye] },
    ...{ sightSegments: sight, lightSegments: light, shadowCasters: [], floors: FLOORS },
  } as VisionScene;
  const indexes = new SegmentIndexes(sight, 2 * CELL);
  const cells = computeVisibleCellsFor(eye, { scene, grid: GRID, indexes, ...eyes.surroundingsOf(eye) });
  const inRow = (bits: CellBits) =>
    told(bits)
      .filter((cell) => cell >= COLS && cell < 2 * COLS)
      .map((cell) => cell - COLS);
  return { seen: inRow(cells), by: eyes.reachedBy([[eye, cells]]).map(inRow) };
}

describe('EyeStoreys', () => {
  it('keeps to the ground a wall that stands on it, and to its storey one that stands on that', () => {
    const blocks = [wallAt(4), wallAt(5, '2')];

    // On the ground the wall at the fourth column ends the look; what is overhead does not.
    expect(columnsSeen(blocks, eyeAt(3, 25)).seen).toEqual([0, 1, 2, 3, 4]);
    // Upstairs it is the one at the fifth.
    expect(columnsSeen(blocks, eyeAt(3, 125)).by[1]).toEqual([0, 3, 4, 5]);
  });

  it('tells what an eye upstairs sees as that storey, and as the ground where the floor is open', () => {
    const { by } = columnsSeen([], eyeAt(3, 125));

    expect(by[1]).toEqual([0, 3, 4, 5]);
    // Down through the opening, but for what lies right under the edge of the floor it stands on.
    expect(by[0]).toEqual([1]);
  });

  it('tells all that an eye on the ground sees as the ground', () => {
    const { seen, by } = columnsSeen([], eyeAt(3, 25));

    expect(by).toEqual([seen, []]);
  });

  it('lays the cells of the storeys over one another for whoever looks down from one', () => {
    const eyes = new EyeStoreys({ floors: FLOORS, grid: GRID, blocks: [], ground: FLAT_GROUND, heights: null });
    const cells = (...set: number[]) => {
      const bits = new CellBits(cellCount(GRID));
      set.forEach((cell) => bits.set(cell));
      return bits;
    };
    const by = [cells(0, 2, 7), cells(3, 2, 7)];

    expect(told(eyes.seenFrom(by, 1))).toEqual([0, 2, 7]);
    // The floor covers the first column and the fourth, is open over the third, and ends before the last.
    expect(told(eyes.seenFrom(by, 2))).toEqual([2, 3, 7]);
  });

  it('has one storey on a table of the ground alone, handed back as it was', () => {
    const eyes = new EyeStoreys({ floors: null, grid: GRID, blocks: [], ground: FLAT_GROUND, heights: null });
    const cells = new CellBits(cellCount(GRID));
    cells.set(3);
    const by = eyes.reachedBy([[eyeAt(1, 500), cells]]);

    expect(by.map(told)).toEqual([[3]]);
    expect(eyes.seenFrom(by, Infinity)).toBe(by[0]);
  });
});
