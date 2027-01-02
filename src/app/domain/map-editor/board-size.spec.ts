import { resizeStorey } from '@axe/domain/map-editor/board-size';
import { roomBuilt } from '@axe/domain/map-editor/room-making';
import { roomStyleOf } from '@axe/domain/map-editor/room-styles';
import { cellsUnderThing } from '@axe/domain/map-editor/rooms';
import { type CellLayer, createLayer, createScene } from '@axe/domain/map-editor/scene';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { cellCenterOf, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { roomBuilder } from '@axe/testing/room-builder';

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'a board of kind %s made smaller',
  (gridType) => {
    const builder = roomBuilder(gridType);
    const oak = (id: string, col: number, row: number) => {
      const { x, y } = cellCenterOf(builder.grid, cellIndexOf(builder.grid, col, row));
      return { ...bundledThing(placeableModelOf('tree_oak')!, id), id, x: x / 50, y: y / 50 };
    };

    it('leaves nothing past its edge, painted or standing, and cuts a wall off there', () => {
      const { cols, rows } = builder.grid;
      const scene = createScene(cols, rows, 50, gridType);
      const layer = createLayer('cell', 'floor') as CellLayer;
      layer.cells = { '2,2': { type: 'solid', color: '#fff' }, '20,2': { type: 'solid', color: '#fff' } };
      scene.layers.push(layer);
      const walls = roomBuilt([], { col: 4, row: 3, width: 12, height: 6 }, roomStyleOf('stoneDungeon'), 2, builder);
      scene.things = [
        oak('in', 3, 3),
        oak('out', 20, 12),
        ...walls.map((wall) => ({ ...wall, pinned: true as const })),
      ];
      resizeStorey(scene, 10, 10, builder.newId);

      const now = cellGridOf(10, 10, 50, gridType);
      expect(Object.keys(layer.cells)).toEqual(['2,2']);
      expect(scene.things.map(({ id }) => id)).toContain('in');
      expect(scene.things.map(({ id }) => id)).not.toContain('out');
      const built = scene.things.filter(({ look }) => look.model === 'wall_stoneDungeon');
      expect(built.length).toBeGreaterThan(0);
      expect(built.every((wall) => wall.pinned && wall.x + wall.width / 2 <= 10.6 && wall.x < 10.6)).toBe(true);
      expect(new Set(built.flatMap((wall) => cellsUnderThing(wall, now))).size).toBeGreaterThan(8);
    });

    it('leaves all there is as it was on one made larger', () => {
      const scene = createScene(builder.grid.cols, builder.grid.rows, 50, gridType);
      const things = [
        oak('a', 3, 3),
        ...roomBuilt([], { col: 4, row: 3, width: 7, height: 6 }, roomStyleOf('crypt'), 2, builder),
      ];
      scene.things = things;
      resizeStorey(scene, 40, 30, builder.newId);
      expect(scene.things).toEqual(things);
    });
  }
);
