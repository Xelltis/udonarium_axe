import { levelledTo, treadsOfCells } from '@axe/domain/map-editor/ground-shapes';
import { raisedCellsOf, withRaisedFloors } from '@axe/domain/map-editor/raised-floor';
import { groundChangeOf, reliefLayerOf, sceneReliefChunks, sceneSpeaksForRelief } from '@axe/domain/map-editor/relief';
import { layRoomFloor, liftRoomFloor, moveRoomFloor, roomFloorOf } from '@axe/domain/map-editor/room-floor';
import { cellKey, createScene, type MapScene } from '@axe/domain/map-editor/scene';
import { sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import { deserializeScene, serializeScene } from '@axe/domain/map-editor/serialize';
import { gridOfScene } from '@axe/domain/map-editor/storeys';
import { cellCenterOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { FLAT_GROUND } from '@axe/domain/tabletop/ground/ground-surface';

const FILL = { type: 'texture', textureId: 'tatami', scale: 1, rotation: 0 } as const;

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'the floors of rooms on posts, on a grid of kind %s',
  (gridType) => {
    const sceneWith = (): MapScene => createScene(14, 12, 50, gridType);
    const cellsIn = (scene: MapScene, left: number, top: number, right: number, bottom: number) => {
      const cells: number[] = [];
      for (let row = top; row <= bottom; row++) {
        for (let col = left; col <= right; col++) cells.push(cellIndexOf(gridOfScene(scene), col, row));
      }
      return cells;
    };
    const heightAt = (scene: MapScene, cell: number) => {
      const { x, y } = cellCenterOf(gridOfScene(scene), cell);
      return sceneGroundOf(scene).heightAt(x / 50, y / 50);
    };
    const lay = (scene: MapScene, cells: number[], rise: number) =>
      layRoomFloor(scene, cells, FILL, 'floors', gridOfScene(scene), rise);

    it('stand over the ground as high as told, and leave the ground beside them be', () => {
      const scene = sceneWith();
      lay(scene, cellsIn(scene, 3, 3, 6, 6), 0.5);
      expect(heightAt(scene, cellsIn(scene, 4, 4, 4, 4)[0])).toBeCloseTo(0.5, 2);
      expect(heightAt(scene, cellsIn(scene, 9, 4, 9, 4)[0])).toBe(0);
    });

    it('lie level over ground of several heights, over the highest of it, whatever it is shaped into later', () => {
      const scene = sceneWith();
      const grid = gridOfScene(scene);
      const floor = cellsIn(scene, 3, 3, 6, 6);
      lay(scene, floor, 0.5);
      const terrace = treadsOfCells(new Set(cellsIn(scene, 5, 1, 9, 9)), grid);
      const raised = levelledTo([], FLAT_GROUND, terrace, { height: 1, face: 'rock', digs: false });
      scene.layers.unshift(reliefLayerOf('relief', raised)!);
      for (const cell of floor) expect(heightAt(scene, cell)).toBeCloseTo(1.5, 2);
      expect(heightAt(scene, cellsIn(scene, 8, 4, 8, 4)[0])).toBeCloseTo(1, 2);
    });

    it('go along with a room that is moved, come down with a floor taken up, and are read back as they were written', () => {
      const scene = sceneWith();
      const grid = gridOfScene(scene);
      const floor = cellsIn(scene, 2, 2, 3, 3);
      lay(scene, floor, 0.5);
      const to = (cell: number) => cell + 4;
      moveRoomFloor(scene, roomFloorOf(scene), { floor: new Set(floor), keeps: new Set(), to }, grid);
      expect([...raisedCellsOf(scene.layers, grid).keys()].sort((a, b) => a - b)).toEqual(
        floor.map(to).sort((a, b) => a - b)
      );
      const read = deserializeScene(serializeScene(scene))!;
      expect([...raisedCellsOf(read.layers, grid)]).toEqual([...raisedCellsOf(scene.layers, grid)]);
      liftRoomFloor(scene, floor.map(to), grid);
      expect(raisedCellsOf(scene.layers, grid).size).toBe(0);
      expect(sceneReliefChunks(scene)).toEqual([]);
    });

    it('have the table lie flat again once the map no longer holds them', () => {
      const scene = sceneWith();
      const floor = cellsIn(scene, 3, 3, 5, 5);
      expect(sceneSpeaksForRelief(scene)).toBe(false);
      lay(scene, floor, 0.5);
      const kept = groundChangeOf(sceneReliefChunks(scene), []);
      expect(kept.length).toBeGreaterThan(0);
      liftRoomFloor(scene, floor, gridOfScene(scene));
      expect(sceneSpeaksForRelief(scene)).toBe(true);
      expect(groundChangeOf(sceneReliefChunks(scene), kept).every(({ treads }) => !treads)).toBe(true);
    });
  }
);

describe('the heights floors on posts are told by', () => {
  it('are left out where they are nothing a floor may have', () => {
    const scene = createScene(6, 6, 50, GridType.SQUARE);
    layRoomFloor(scene, [0, 1], FILL, 'floors', gridOfScene(scene), 0.5);
    const told = JSON.parse(serializeScene(scene)) as { layers: { raised?: Record<string, unknown> }[] };
    told.layers.find(({ raised }) => raised)!.raised = {
      [cellKey(0, 0)]: 'high',
      [cellKey(1, 0)]: 99,
      [cellKey(2, 0)]: -1,
    };
    const raised = raisedCellsOf(deserializeScene(JSON.stringify(told))!.layers, gridOfScene(scene));
    expect([...raised]).toEqual([[1, 4]]);
  });

  it('are nothing to a map with none, whose ground is the very same', () => {
    const scene = createScene(6, 6, 50, GridType.SQUARE);
    expect(withRaisedFloors([], scene)).toEqual([]);
  });
});
