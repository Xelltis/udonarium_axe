import { TestBed } from '@angular/core/testing';
import { cellsOfGarden, gardenMovedTo, gardenOf } from '@axe/domain/map-editor/garden-making';
import type { CellLayer } from '@axe/domain/map-editor/scene';
import { sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import { deserializeScene, serializeScene } from '@axe/domain/map-editor/serialize';
import { cellCenterOf, cellIndexAt, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { MapEditorGardens } from '@axe/features/map-editor/editor/map-editor-gardens';
import { MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const BARE_HAND = { shift: false, alt: false };

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL])('MapEditorGardens on a grid of kind %s', (gridType) => {
  let state: MapEditorState;
  let gardens: MapEditorGardens;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, MapEditorState, MapEditorGardens, MapEditorRooms, MapEditorThings],
    });
    state = TestBed.inject(MapEditorState);
    gardens = TestBed.inject(MapEditorGardens);
    state.newScene(40, 34, 50, 'transparent');
    state.setGridType(gridType);
    state.tool.set('garden');
  });

  const spot = (col: number, row: number) => {
    const { x, y } = cellCenterOf(gardens.grid(), cellIndexOf(gardens.grid(), col, row));
    return { x: x / 50, y: y / 50 };
  };
  const draw = (from: [number, number], to: [number, number]) => {
    gardens.down(spot(...from));
    gardens.move(spot(...to));
    return gardens.up();
  };
  const things = () => state.current.things ?? [];
  const ground = () =>
    state.current.layers.find((layer): layer is CellLayer => layer.kind === 'cell' && layer.gardens === true);
  const laidOn = () => Object.keys(ground()?.cells ?? {});

  /** How many cells the garden picked has: all of its box but for the corners a round of hexes leaves out. */
  const ownCells = () => cellsOfGarden(gardens.garden()!, gardens.grid()).size;

  it('lays a garden out where the ground for it is drawn, picked at once, as one step of the history', () => {
    gardens.takeKind('raked');
    gardens.down(spot(4, 4));
    gardens.move(spot(16, 14));
    expect(gardens.draft()).toEqual({ col: 4, row: 4, width: 13, height: 11 });
    expect(gardens.isDraftTooSmall()).toBe(false);
    expect(gardens.up()).toBe('done');
    expect(gardens.garden()).toMatchObject({ kind: 'raked', front: 's' });
    expect(laidOn()).toHaveLength(ownCells());
    expect(things().length).toBeGreaterThan(3);
    state.undo();
    expect([things().length, gardens.garden(), laidOn().length]).toEqual([0, null, 0]);
  });

  it('lays none where there is no room for one of its kind, and says so', () => {
    gardens.takeKind('shrine');
    gardens.down(spot(4, 4));
    gardens.move(spot(10, 10));
    expect(gardens.isDraftTooSmall()).toBe(true);
    expect(gardens.up()).toBe('tooSmall');
    expect([things(), ground()]).toEqual([[], undefined]);
  });

  it('grows a jungle as thickly as is asked for, the one picked as well, and tells how thickly that grows', () => {
    gardens.takeKind('jungle');
    gardens.takeThickness(1);
    draw([2, 2], [18, 18]);
    const thin = things().length;
    gardens.takeThickness(3);
    expect(things().length).toBeGreaterThan(thin);
    expect([gardens.garden()!.thickness, gardens.thicknessNow()]).toEqual([3, 3]);
    state.undo();
    expect(things()).toHaveLength(thin);
  });

  it('has the path through a jungle go where that goes, and go with it as it is taken away', () => {
    gardens.takeKind('jungle');
    draw([2, 2], [14, 14]);
    const strokes = () => ground()?.strokes ?? [];
    const [path] = strokes();
    expect(strokes()).toHaveLength(1);
    gardens.nudge(4, 2);
    expect(strokes()).toHaveLength(1);
    const [now] = strokes();
    expect(now.points[1]).toBeGreaterThan(path.points[1] + 1);
    expect(now.points.length).toBe(path.points.length);
    gardens.relay();
    expect(strokes()).toHaveLength(1);
    gardens.remove();
    expect([strokes().length, things().length]).toEqual([0, 0]);
  });

  it('lays the one picked out anew, turns it round and makes it one of another kind, each over the ground it had', () => {
    gardens.takeKind('roji');
    draw([4, 4], [16, 16]);
    const cells = laidOn().sort();
    const told = () => things().map(({ look, x, y }) => [look.model, x, y].join());
    const before = told();
    gardens.relay();
    expect(told()).not.toEqual(before);
    expect(gardens.garden()!.front).toBe('s');
    gardens.turnRound();
    expect(gardens.garden()!.front).toBe('w');
    expect(gardens.mayBe('shrine')).toBe(true);
    gardens.make('raked');
    expect(gardens.garden()).toMatchObject({ kind: 'raked', box: { col: 4, row: 4 } });
    expect(laidOn().sort()).toEqual(cells);
    expect(new Set(things().map(({ group }) => group)).size).toBe(1);
  });

  it('is taken hold of by a press on it and moved with its ground, and put back where the moving is called off', () => {
    draw([4, 4], [12, 12]);
    gardens.unpick();
    const [first] = things();
    gardens.down(spot(8, 8));
    expect(gardens.garden()).not.toBeNull();
    gardens.move(spot(14, 12));
    gardens.up();
    expect(gardens.garden()!.box).toMatchObject({ col: 10, row: 8 });
    expect(laidOn()).toHaveLength(ownCells());
    expect(ground()!.cells['5,5']).toBeUndefined();
    expect(things()[0].x - first.x).toBeCloseTo(spot(14, 8).x - spot(8, 8).x, 6);

    const laid = laidOn().length;
    gardens.down(spot(12, 12));
    gardens.move(spot(16, 16));
    gardens.callOff();
    expect(laidOn()).toHaveLength(laid);
    expect(gardenOf(things()[0].group)!.box).toMatchObject({ col: 10, row: 8 });
  });

  it('goes as it stands once a hand has changed anything in it, and is laid anew round a house where none has', () => {
    draw([4, 4], [14, 14]);
    const group = things()[0].group!;
    const stone = things().find(({ look }) => look.model.startsWith('prop_stones'))!;
    const turned = { ...stone, turn: 33 };
    state.applyCommitted((scene) => {
      scene.things = scene.things!.filter((thing) => thing !== stone).concat(turned);
    });
    const count = things().length;
    gardens.down(spot(9, 9));
    gardens.move(spot(13, 11));
    gardens.move(spot(15, 13));
    gardens.up();
    expect(gardens.garden()!.box).toMatchObject({ col: 10, row: 8 });
    expect(laidOn()).toHaveLength(ownCells());
    expect(things()).toHaveLength(count);
    const now = things().find(({ id }) => id === turned.id)!;
    expect(now).toMatchObject({ turn: 33, group: gardenMovedTo(group, 6, 4) });
    expect(now.x - turned.x).toBeCloseTo(spot(10, 8).x - spot(4, 4).x, 6);
    gardens.nudge(1, 0);
    expect(things().find(({ id }) => id === turned.id)!.turn).toBe(33);
    expect(things()).toHaveLength(count);
  });

  it('is as a hand left it where the moving of it is called off, with no step of the history made or lost', () => {
    draw([4, 4], [14, 14]);
    state.applyCommitted((scene) => (scene.things = scene.things!.slice(1)));
    state.applyCommitted((scene) => (scene.things = scene.things!.slice(1)));
    state.undo();
    const before = serializeScene(state.current);
    gardens.down(spot(9, 9));
    gardens.move(spot(13, 11));
    expect(gardens.callOff()).toBe(true);
    expect(serializeScene(state.current)).toBe(before);
    expect(state.canRedo()).toBe(true);
  });

  it('is taken away with its ground, what was painted under it showing again, and stays on the board as it is stepped', () => {
    draw([2, 2], [10, 10]);
    expect(gardens.nudge(-9, 0)).toBe(true);
    expect(gardens.garden()!.box.col).toBe(0);
    expect(gardens.remove()).toBe(true);
    expect([things(), laidOn()]).toEqual([[], []]);
    expect([gardens.remove(), gardens.nudge(1, 0)]).toEqual([false, false]);
  });

  it('has its ground go along as what stands in it is carried about as things, onto whole cells, and go with it as that is taken off', () => {
    const hands = TestBed.inject(MapEditorThings);
    draw([4, 4], [12, 12]);
    const before = things();
    gardens.unpick();
    hands.pick([before[0].id]);
    hands.takeHold({ x: 6, y: 6 });
    const [from, to] = [spot(4, 4), spot(8, 6)];
    hands.carry({ x: 6 + to.x - from.x + 0.5, y: 6 + to.y - from.y });
    hands.letGo();
    const { box } = gardenOf(things()[0].group)!;
    expect(box).toMatchObject({ row: 6, width: 9, height: 9 });
    expect(things()[0].x - before[0].x).toBeCloseTo(spot(box.col, 6).x - from.x, 6);
    expect(ground()!.cells[`${box.col + 4},10`]).toBeDefined();
    expect(ground()!.cells['4,4']).toBeUndefined();
    gardens.down(spot(box.col + 4, 10));
    gardens.up();
    expect(laidOn()).toHaveLength(ownCells());
    state.undo();
    expect(gardenOf(things()[0].group)!.box).toMatchObject({ col: 4, row: 4 });
    expect(ground()!.cells['5,5']).toBeDefined();

    hands.pick([things()[0].id]);
    hands.remove();
    expect([things(), laidOn()]).toEqual([[], []]);
  });

  it('is picked again after the map was put away and opened, by what its things tell of it', () => {
    draw([4, 4], [14, 14]);
    const read = deserializeScene(serializeScene(state.current))!;
    state.loadScene(read);
    gardens.unpick();
    gardens.down(spot(9, 9));
    gardens.up();
    expect(gardens.garden()).toMatchObject({ kind: 'raked', box: { col: 4, row: 4, width: 11, height: 11 } });
    gardens.relay();
    expect(laidOn()).toHaveLength(ownCells());
  });

  it('has the paper doors of the house beside it open onto it, wherever they looked out before, as part of the one step', () => {
    const rooms = TestBed.inject(MapEditorRooms);
    state.tool.set('room');
    rooms.takeStyle('mattedHouse');
    rooms.down(spot(6, 6), BARE_HAND);
    rooms.move(spot(16, 14), BARE_HAND);
    rooms.up();
    rooms.kindId.set('parlour');
    expect(rooms.fit()).toBe(true);
    const windowRows = () => {
      const { grid } = gardens;
      const windows = things().filter(({ look }) => look.wallLook === 'window');
      return new Set(windows.map(({ x, y }) => Math.floor(cellIndexAt(grid(), x * 50, y * 50) / 40)));
    };
    expect([...windowRows()]).toEqual([6]);
    state.tool.set('garden');
    draw([6, 15], [16, 25]);
    expect(gardens.garden()!.front).toBe('n');
    expect([...windowRows()]).toEqual([14]);
    // Its floor goes on before them as boards, out over the ground of the garden.
    const { x, y } = spot(11, 14);
    expect(sceneGroundOf(state.current).heightAt(x, y + 0.3)).toBe(0.5);
    state.undo();
    expect([...windowRows()]).toEqual([6]);
  });

  it('is laid to be looked at from the house it is drawn beside, up to the wall of that, and leaves its rooms alone', () => {
    const rooms = TestBed.inject(MapEditorRooms);
    state.tool.set('room');
    rooms.takeStyle('mattedHouse');
    rooms.down(spot(6, 16), BARE_HAND);
    rooms.move(spot(16, 24), BARE_HAND);
    rooms.up();
    const house = things().length;
    state.tool.set('garden');
    draw([6, 6], [16, 15]);
    expect(gardens.garden()!.front).toBe('s');
    expect(ground()!.cells['10,16']).toMatchObject({ textureId: 'black_pebbles' });
    expect(ground()!.cells['10,18']).toBeUndefined();
    gardens.remove();
    expect([things().length, laidOn().length]).toEqual([house, 0]);
  });
});
