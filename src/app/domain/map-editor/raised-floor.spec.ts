import { levelledTo, treadsOfCells } from '@axe/domain/map-editor/ground-shapes';
import { raisedCellsOf, withRaisedFloors } from '@axe/domain/map-editor/raised-floor';
import { groundChangeOf, reliefLayerOf, sceneReliefChunks, sceneSpeaksForRelief } from '@axe/domain/map-editor/relief';
import { layRoomFloor, liftRoomFloor, moveRoomFloor, roomFloorOf } from '@axe/domain/map-editor/room-floor';
import { roomBuilt, wallOfStyle, wallsOver } from '@axe/domain/map-editor/room-making';
import { roomStyleOf } from '@axe/domain/map-editor/room-styles';
import { builtOn, cellsOfBox, wallLinesIn } from '@axe/domain/map-editor/rooms';
import { cellKey, createScene, type MapScene } from '@axe/domain/map-editor/scene';
import { sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import { deserializeScene, serializeScene } from '@axe/domain/map-editor/serialize';
import { ShipHull } from '@axe/domain/map-editor/ship-hull';
import { gridOfScene } from '@axe/domain/map-editor/storeys';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { floorsUnderWalls } from '@axe/domain/map-editor/wall-floors';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import { cellCenterOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { FLAT_GROUND } from '@axe/domain/tabletop/ground/ground-surface';
import { boardShapeOf } from '@axe/domain/tabletop/world/board-shape';
import { steppedGroundPlan } from '@axe/domain/tabletop/world/stepped-ground-mesh';
import { roomBuilder } from '@axe/testing/room-builder';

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

    it('stand on stone where they are of stone, and on posts where they are of anything else', () => {
      const scene = sceneWith();
      const [mats, stone] = [cellsIn(scene, 2, 3, 5, 6), cellsIn(scene, 6, 3, 9, 6)];
      lay(scene, mats, 1);
      layRoomFloor(scene, stone, { ...FILL, textureId: 'sewer_bricks' }, 'floors', gridOfScene(scene), 1);
      const { treads } = sceneGroundOf(scene);
      const faceAt = (cell: number) => {
        const { x, y } = cellCenterOf(gridOfScene(scene), cell);
        return treads!.at(Math.floor((x / 50) * 4), Math.floor((y / 50) * 4))!.face;
      };
      expect(new Set(mats.map(faceAt))).toEqual(new Set(['underfloor']));
      expect(new Set(stone.map(faceAt))).toEqual(new Set(['footing']));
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

    it('end on the very lines of the walls round them, whichever way those run, with nothing of them standing out past one', () => {
      const scene = sceneWith();
      const builder = roomBuilder(gridType, 14, 12);
      const { grid } = builder;
      const box = { col: 2, row: 2, width: 8, height: 8 };
      scene.things = roomBuilt([], box, roomStyleOf('mattedHouse'), 2, builder);
      const { inside } = cellsOfBox(box, grid);
      lay(scene, [...inside], 0.5);
      const built = builtOn(scene.things, grid);
      const lines = [...built.keys()].flatMap((cell) => {
        const from = cellCenterOf(grid, cell);
        return besideCell(grid, cell).flatMap((near) =>
          built.has(near) ? [{ from, to: cellCenterOf(grid, near) }] : []
        );
      });
      const offLines = ({ x, y }: MapSpot) =>
        Math.min(
          ...lines.map(({ from, to }) => {
            const [dx, dy] = [to.x - from.x, to.y - from.y];
            const along = Math.min(1, Math.max(0, ((x - from.x) * dx + (y - from.y) * dy) / (dx * dx + dy * dy)));
            return Math.hypot(from.x + dx * along - x, from.y + dy * along - y);
          })
        );
      const { hexes, box: board } = boardShapeOf(14, 12, 50, gridType);
      const { edges } = steppedGroundPlan(hexes, board, sceneGroundOf(scene), 50);
      expect(edges.length).toBeGreaterThan(20);
      expect(Math.max(...edges.flatMap(({ from, to }) => [offLines(from), offLines(to)]))).toBeLessThan(1);
    });

    it('end on the walls of a ship, which run straight and aslant', () => {
      const scene = sceneWith();
      const builder = roomBuilder(gridType, 14, 12);
      const { grid } = builder;
      const hull = new ShipHull({ col: 1, row: 2, width: 12, height: 7 }, 'e', grid);
      scene.things = wallsOver(hull.side, wallOfStyle(roomStyleOf('sailingShip'), builder), builder);
      lay(scene, [...hull.within, ...hull.side], 0.5);
      const lines = wallLinesIn(builtOn(scene.things, grid), grid);
      const stretches = [...hull.side].flatMap((cell) => {
        const middle = cellCenterOf(grid, cell);
        return besideCell(grid, cell)
          .filter((near) => near >= 0 && lines.joins(cell, near))
          .map((near) => {
            const past = cellCenterOf(grid, near);
            return { from: lines.middleOf(cell), to: { x: (middle.x + past.x) / 2, y: (middle.y + past.y) / 2 } };
          });
      });
      const offLines = ({ x, y }: MapSpot) =>
        Math.min(
          ...stretches.map(({ from, to }) => {
            const [dx, dy] = [to.x - from.x, to.y - from.y];
            const along = Math.min(1, Math.max(0, ((x - from.x) * dx + (y - from.y) * dy) / (dx * dx + dy * dy)));
            return Math.hypot(from.x + dx * along - x, from.y + dy * along - y);
          })
        );
      const { hexes, box: board } = boardShapeOf(14, 12, 50, gridType);
      const { edges } = steppedGroundPlan(hexes, board, sceneGroundOf(scene), 50);
      expect(edges.length).toBeGreaterThan(20);
      // Where it runs aslant over squares a floor ends a tread short of it, and past it nowhere.
      const middle = hull.spotAt({ u: 6.5, v: (hull.sides().port + hull.sides().starboard) / 2 });
      for (const at of edges.flatMap(({ from, to }) => [from, to])) {
        const inward = { x: at.x + Math.sign(middle.x * 50 - at.x), y: at.y + Math.sign(middle.y * 50 - at.y) };
        const isShort = gridType === GridType.SQUARE && offLines(at) < 18 && offLines(inward) > offLines(at);
        expect(offLines(at) < 1 || isShort).toBe(true);
      }
    });

    it('end on them as well once the cells of the map are made another size, with nothing else of it changed', () => {
      const scene = sceneWith();
      const style = roomStyleOf('sailingShip');
      const box = { col: 3, row: 2, width: 7, height: 7 };
      scene.things = roomBuilt([], box, style, 2, roomBuilder(gridType, 14, 12));
      const { inside, edge } = cellsOfBox(box, gridOfScene(scene), style.wall);
      lay(scene, inside, 0.5);
      const floorsOf = (map: MapScene) =>
        [...floorsUnderWalls(map, gridOfScene(map))].map(([cell, floors]) => [
          cell,
          floors.map(({ corners, meet }) => [corners, meet && [meet.x.toFixed(4), meet.y.toFixed(4)]]),
        ]);
      const before = floorsOf(scene);
      expect(before.length).toBeGreaterThanOrEqual(edge.length - 4);
      scene.cellPx = 80;
      expect(floorsOf(scene)).toEqual(before);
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
