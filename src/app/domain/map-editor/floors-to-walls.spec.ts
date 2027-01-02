import { doorInHand } from '@axe/domain/map-editor/doors';
import { floorChangedIn, floorSeen } from '@axe/domain/map-editor/floor-changes';
import { floorsToWalls } from '@axe/domain/map-editor/floors-to-walls';
import { layGardenFloor } from '@axe/domain/map-editor/garden-floor';
import { gardenLaid } from '@axe/domain/map-editor/garden-making';
import { layRoomFloor } from '@axe/domain/map-editor/room-floor';
import { roomBuilt } from '@axe/domain/map-editor/room-making';
import { roomStyleOf } from '@axe/domain/map-editor/room-styles';
import { builtOn, cellsOfBox } from '@axe/domain/map-editor/rooms';
import { type CellLayer, createScene, type FillStyle, type MapScene } from '@axe/domain/map-editor/scene';
import { deserializeScene, serializeScene } from '@axe/domain/map-editor/serialize';
import { cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { roomBuilder } from '@axe/testing/room-builder';

const fillOf = (textureId: string): FillStyle => ({ type: 'texture', textureId, scale: 1, rotation: 0 }) as FillStyle;
const BOX = { col: 3, row: 3, width: 7, height: 7 };

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'the floors of rooms brought up to their walls, on a grid of kind %s',
  (gridType) => {
    const builder = roomBuilder(gridType, 20, 14);
    const { grid } = builder;
    const sceneOf = (styleId: string): MapScene => {
      const scene = createScene(20, 14, 50, gridType);
      const { inside, edge } = cellsOfBox(BOX, grid);
      scene.things = roomBuilt([], BOX, roomStyleOf(styleId), 2, builder);
      layRoomFloor(scene, [...inside, ...edge], fillOf('oak_parquet'), 'floors', grid);
      return scene;
    };
    const splitOf = (scene: MapScene) =>
      floorsToWalls(scene).layers.find((layer): layer is CellLayer => layer.kind === 'cell' && !!layer.split)?.split;

    it('lie under each wall on the side of the room alone, and nothing out of doors', () => {
      const split = splitOf(sceneOf('timberHouse'))!;
      expect(Object.keys(split)).toHaveLength(cellsOfBox(BOX, grid).edge.length);
      for (const sides of Object.values(split)) {
        const corners = sides.flatMap((side) => [...side.corners]).sort();
        expect(new Set(corners).size).toBe(corners.length);
        expect(sides.some(({ fill }) => fill === null)).toBe(true);
      }
      expect(split['6,3'].some(({ fill }) => fill !== null)).toBe(true);
    });

    it('have a strip on the ground all round a school', () => {
      const split = splitOf(sceneOf('school'))!;
      const laid = split['6,3'].map(({ fill }) => fill?.type === 'texture' && fill.textureId);
      expect(new Set(laid)).toEqual(new Set(['oak_parquet', 'concrete_floor']));
    });

    it('change where a wall is taken away, and are the very same where nothing is', () => {
      const scene = sceneOf('timberHouse');
      const before = floorSeen(floorsToWalls(scene));
      expect(floorChangedIn(before, floorSeen(floorsToWalls(scene)), scene)).toBeNull();
      const gone = cellIndexOf(grid, 6, 3);
      const held = builder.newId();
      scene.things = scene.things!.flatMap((thing) =>
        thing.y < 4.2 && thing.y > 2.5 ? [] : [{ ...thing, group: held }]
      );
      expect(gone).toBeGreaterThan(0);
      expect(floorChangedIn(before, floorSeen(floorsToWalls(scene)), scene)).not.toBeNull();
    });

    it('are no part of a map that is read', () => {
      const read = deserializeScene(serializeScene(floorsToWalls(sceneOf('timberHouse'))))!;
      expect(read.layers.some((layer) => 'split' in layer)).toBe(false);
    });
  }
);

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL])('the ground of a garden, on a grid of kind %s', (gridType) => {
  const builder = roomBuilder(gridType, 24, 24);
  const { grid } = builder;
  const plan = { kind: 'roji', front: 's', seed: 3, box: { col: 4, row: 4, width: 11, height: 11 } } as const;

  it('ends at the fence round it, and at the gate in that as the fence would run on, and none of it lies past them', () => {
    const scene = createScene(24, 24, 50, gridType);
    const { things, floors } = gardenLaid(plan, builtOn([], grid), {
      ...builder,
      nameOf: ({ id }) => id,
      gate: doorInHand('door_wicket', 'gate', ''),
    });
    scene.things = things;
    layGardenFloor(scene, floors, 'garden', grid);
    const layer = floorsToWalls(scene).layers.find((one): one is CellLayer => one.kind === 'cell' && !!one.split)!;
    const { edge } = cellsOfBox(plan.box, grid);
    expect(Object.keys(layer.split!)).toHaveLength(edge.length);
    for (const [key, parts] of Object.entries(layer.split!)) {
      const laid = parts.filter(({ fill }) => fill !== null).flatMap(({ corners }) => corners);
      const all = parts.flatMap(({ corners }) => corners);
      expect([key, laid.length < all.length]).toEqual([key, true]);
    }
    expect(deserializeScene(serializeScene(scene))!.layers.some((one) => one.kind === 'cell' && one.gardens)).toBe(
      true
    );
  });
});
