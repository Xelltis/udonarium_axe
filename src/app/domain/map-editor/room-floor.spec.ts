import {
  hasRoomFloor,
  layRoomFloor,
  liftRoomFloor,
  moveRoomFloor,
  roomFloorOf,
} from '@axe/domain/map-editor/room-floor';
import {
  type CellLayer,
  createLayer,
  createScene,
  type FillStyle,
  type MapLayer,
  type MapScene,
} from '@axe/domain/map-editor/scene';
import { deserializeScene, serializeScene } from '@axe/domain/map-editor/serialize';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';

const GRASS: FillStyle = { type: 'solid', color: '#3a7' };
const BOARDS: FillStyle = { type: 'solid', color: '#a73' };

describe('the floors of rooms', () => {
  const grid = cellGridOf(10, 8, 50, GridType.SQUARE);
  let scene: MapScene;
  const layerNamed = (name: string) => scene.layers.find((layer): layer is CellLayer => layer.name === name)!;

  beforeEach(() => {
    scene = createScene(10, 8, 50, GridType.SQUARE);
    const grass = { ...(createLayer('cell', 'grass') as CellLayer), cells: { '0,0': GRASS, '1,0': GRASS } };
    const picture: MapLayer = { ...createLayer('image', 'floor of the table'), locked: true };
    scene.layers = [picture, grass, createLayer('text', 'names')];
  });

  it('are laid over the ground of the map and under what is written on it, the ground left as it is', () => {
    layRoomFloor(scene, [0, 1], BOARDS, 'rooms', grid);
    layRoomFloor(scene, [11], BOARDS, 'rooms', grid);

    expect(scene.layers.map(({ name }) => name)).toEqual(['floor of the table', 'grass', 'rooms', 'names']);
    expect(layerNamed('rooms').cells).toEqual({ '0,0': BOARDS, '1,0': BOARDS, '1,1': BOARDS });
    expect(layerNamed('grass').cells).toEqual({ '0,0': GRASS, '1,0': GRASS });
    expect(hasRoomFloor(scene, [5, 11], grid)).toBe(true);
    expect(hasRoomFloor(scene, [5], grid)).toBe(false);
  });

  it('are taken up again for what is under them to show, and nothing else is', () => {
    layRoomFloor(scene, [0, 1], BOARDS, 'rooms', grid);
    liftRoomFloor(scene, [0, 5], grid);
    expect(layerNamed('rooms').cells).toEqual({ '1,0': BOARDS });
    expect(layerNamed('grass').cells).toEqual({ '0,0': GRASS, '1,0': GRASS });
  });

  it('go along with a room from where they were, but for what another room stands on', () => {
    layRoomFloor(scene, [0, 1, 2], BOARDS, 'rooms', grid);
    const before = roomFloorOf(scene);
    const move = { floor: new Set([0, 1, 2]), keeps: new Set([2]), to: (cell: number) => cell + 10 };
    moveRoomFloor(scene, before, move, grid);
    expect(Object.keys(layerNamed('rooms').cells).sort()).toEqual(['0,1', '1,1', '2,0', '2,1']);

    moveRoomFloor(scene, before, null, grid);
    expect(layerNamed('rooms').cells).toEqual({ ...before });
  });

  it('are laid on a layer of their own where the one there is locked, and are known again once saved', () => {
    layRoomFloor(scene, [0], BOARDS, 'rooms', grid);
    layerNamed('rooms').locked = true;
    layRoomFloor(scene, [1], BOARDS, 'more rooms', grid);
    expect(layerNamed('more rooms').cells).toEqual({ '1,0': BOARDS });

    const read = deserializeScene(serializeScene(scene))!;
    expect(read.layers.map((layer) => layer.kind === 'cell' && layer.rooms === true)).toEqual([
      false,
      false,
      true,
      true,
      false,
    ]);
  });
});
