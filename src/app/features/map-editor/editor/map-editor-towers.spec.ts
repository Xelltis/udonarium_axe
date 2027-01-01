import { TestBed } from '@angular/core/testing';
import type { CellLayer, MapScene, TextureFill } from '@axe/domain/map-editor/scene';
import { deserializeScene, serializeScene } from '@axe/domain/map-editor/serialize';
import { storeysOf } from '@axe/domain/map-editor/storeys';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import { cellCenterOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { MapEditorTowers } from '@axe/features/map-editor/editor/map-editor-towers';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL])('MapEditorTowers on a grid of kind %s', (gridType) => {
  let state: MapEditorState;
  let towers: MapEditorTowers;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, MapEditorState, MapEditorTowers, MapEditorRooms, MapEditorThings],
    });
    state = TestBed.inject(MapEditorState);
    towers = TestBed.inject(MapEditorTowers);
    state.newScene(30, 26, 50, 'transparent');
    state.setGridType(gridType);
    state.tool.set('tower');
  });

  const spot = (col: number, row: number) => {
    const { x, y } = cellCenterOf(towers.grid(), cellIndexOf(towers.grid(), col, row));
    return { x: x / 50, y: y / 50 };
  };
  const draw = (from: [number, number], out: number) => {
    const { x, y } = spot(...from);
    towers.down({ x, y });
    towers.move({ x: x + out, y });
    return towers.up();
  };
  const storeys = () => storeysOf(state.whole);
  const countIn = (storey: MapScene, name: string) =>
    (storey.things ?? []).filter(({ look }) => bundledNameOf(look.model) === name).length;

  it('builds a tower from its middle outward as one step, a storey to each floor and one to its roof, that in hand', () => {
    const { x, y } = spot(12, 12);
    towers.setLevels(3);
    towers.down({ x, y });
    expect(towers.draft()).toBeNull();
    towers.move({ x: x + 4.6, y });
    const { edge, inside, isTooSmall } = towers.draft()!;
    expect(isTooSmall).toBe(false);
    expect(edge.length).toBeGreaterThan(25);
    expect(inside.length).toBeGreaterThan(40);
    expect(towers.up()).toBe('done');
    expect([towers.draft(), storeys().length, state.storey()]).toEqual([null, 4, 4]);
    expect(storeys().map((storey) => countIn(storey, 'prop_spiralStair'))).toEqual([1, 1, 1, 0]);
    expect(countIn(storeys()[2], 'prop_greatTelescope')).toBe(1);
    state.undo();
    expect([storeys().length, state.whole.things ?? []]).toEqual([1, []]);
  });

  it('builds none whose wall would be too near its middle, or past the edge of the map, nor one called off', () => {
    expect(draw([12, 12], 2)).toBe('tooSmall');
    expect(draw([2, 12], 5)).toBe('offBoard');
    const { x, y } = spot(12, 12);
    towers.down({ x, y });
    towers.move({ x: x + 5, y });
    expect([towers.callOff(), towers.up(), towers.callOff()]).toEqual([true, null, false]);
    expect(state.whole.things ?? []).toEqual([]);
  });

  it('takes the place of one drawn before over the same ground, and is kept with the map as it is', () => {
    draw([12, 12], 5);
    const before = storeys().map(({ things = [] }) => things.filter(({ fitting }) => !fitting).length);
    draw([12, 12], 5);
    expect(storeys().map(({ things = [] }) => things.filter(({ fitting }) => !fitting).length)).toEqual(before);
    const fills = ({ layers }: MapScene) =>
      layers.flatMap((layer) => (layer.kind === 'cell' ? Object.values((layer as CellLayer).cells) : []));
    const stars = (scene: MapScene) =>
      storeysOf(scene).flatMap((storey) =>
        fills(storey).filter((fill): fill is TextureFill => fill.type === 'texture' && fill.textureId === 'star_mosaic')
      );
    const [star] = stars(state.whole);
    const { x, y } = spot(12, 12);
    const half = (star.scale * 8) / 2;
    expect([star.from!.x + half, star.from!.y + half]).toEqual([expect.closeTo(x, 5), expect.closeTo(y, 5)]);
    expect(stars(deserializeScene(serializeScene(state.whole))!)[0].from).toEqual(star.from);
  });

  it('sets nothing out in an empty one', () => {
    towers.isFitted.set(false);
    draw([12, 12], 4);
    expect(storeys().flatMap(({ things = [] }) => things.filter(({ fitting }) => fitting))).toEqual([]);
  });
});
