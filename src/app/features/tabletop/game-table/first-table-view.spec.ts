import { makeDefaultTable, makeDefaultTabletopObjects } from '@axe/application/tabletop/tabletop-default-setup';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { Matrix3D } from '@axe/core/transform/matrix-3d';
import {
  DEFAULT_TABLE_CAMERA_VIEW,
  pageOfTablePoint,
  type TableLayout,
  tableSceneMatrix,
} from '@axe/domain/tabletop/camera/table-camera';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { LYING_LIFT_PX } from '@axe/domain/tabletop/world/table-sprites';
import { firstTableView, firstViewPoints } from '@axe/features/tabletop/game-table/first-table-view';

function firstTable(standing = true): GameTable {
  makeDefaultTable(ImageStorage.instance);
  makeDefaultTabletopObjects(ImageStorage.instance, (key) => key, standing);
  return TableSelecter.instance.viewTable!;
}

function layoutOf(table: GameTable, width: number, height: number): TableLayout {
  return {
    left: 0,
    top: 0,
    width,
    height,
    boardWidth: table.width * table.gridSize,
    boardHeight: table.height * table.gridSize,
  };
}

/** How far across the page each point framed is drawn. */
function acrossOf(table: GameTable, layout: TableLayout): number[] {
  const view = firstTableView(DEFAULT_TABLE_CAMERA_VIEW, layout, table);
  const scene = tableSceneMatrix(view, layout, new Matrix3D());
  return firstViewPoints(table).map((point) => pageOfTablePoint(scene, point.x, point.y, point.z).x);
}

/** How far left any point framed is drawn on the page. */
function leftmost(table: GameTable, layout: TableLayout): number {
  return Math.min(...acrossOf(table, layout));
}

describe('the view a first table opens with', () => {
  it('frames the corners of the table and of the tutorial board standing on its north edge', () => {
    const table = firstTable();
    const width = table.width * table.gridSize;
    const height = table.height * table.gridSize;
    const board = table.whiteBoards[0];

    expect(firstViewPoints(table)).toEqual(
      expect.arrayContaining([
        { x: 0, y: 0, z: 0 },
        { x: width, y: height, z: 0 },
        expect.objectContaining({ x: 0, z: board.height * table.gridSize }),
        expect.objectContaining({ x: width, z: board.height * table.gridSize }),
      ])
    );
    expect(firstViewPoints(table)).toHaveLength(8);
  });

  it('frames the board lying north of the table where it is laid flat', () => {
    const table = firstTable(false);
    const board = table.whiteBoards[0];

    expect(firstViewPoints(table)).toEqual(
      expect.arrayContaining([expect.objectContaining({ x: 0, y: -board.height * table.gridSize, z: LYING_LIFT_PX })])
    );
  });

  it('frames no board other than the tutorial’s', () => {
    const table = firstTable();
    const other = WhiteBoard.create('', 4, 4, 1, 'someoneElsesBoard');
    other.location.x = -2000;
    table.appendChild(other);

    expect(firstViewPoints(table).some((point) => point.x < 0)).toBe(false);
  });

  it('frames in the middle of the whole table, as no panel opens over its left at start', () => {
    const table = firstTable();
    const across = acrossOf(table, layoutOf(table, 1280, 720));
    const left = Math.min(...across);
    const right = 1280 - Math.max(...across);

    expect(left).toBeGreaterThanOrEqual(24);
    expect(right).toBeGreaterThanOrEqual(24);
    expect(Math.abs(left - right)).toBeLessThan(2);
  });

  it('keeps what it frames inside a table that starts further right, beside panels docked at the left', () => {
    const table = firstTable();
    const layout = { ...layoutOf(table, 800, 1400), left: 600, frameWidth: 1400 };

    expect(leftmost(table, layout)).toBeGreaterThanOrEqual(layout.left);
  });
});
