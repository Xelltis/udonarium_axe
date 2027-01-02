import { TestBed } from '@angular/core/testing';
import { doorKindAt } from '@axe/domain/map-editor/room-making';
import { ROOM_STYLES } from '@axe/domain/map-editor/room-styles';
import type { CellLayer, FillStyle } from '@axe/domain/map-editor/scene';
import { groundLiftOfThing, sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { floorsUnderWalls } from '@axe/domain/map-editor/wall-floors';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import { cellCenterOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorStoreys } from '@axe/features/map-editor/editor/map-editor-storeys';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const BARE_HAND = { shift: false, alt: false };
const GRASS: FillStyle = { type: 'solid', color: '#3a7' };

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'MapEditorRooms on a grid of kind %s',
  (gridType) => {
    let state: MapEditorState;
    let rooms: MapEditorRooms;

    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [...TEST_PROVIDERS, MapEditorState, MapEditorRooms, MapEditorStoreys],
      });
      state = TestBed.inject(MapEditorState);
      rooms = TestBed.inject(MapEditorRooms);
      state.newScene(24, 18, 50, 'transparent');
      state.setGridType(gridType);
      state.tool.set('room');
    });

    /** How many corners of a room on hexes are left bare, as nothing needs closing off there. */
    const spare = gridType === GridType.SQUARE ? 0 : 2;
    const cell = (col: number, row: number) => cellIndexOf(rooms.grid(), col, row);
    const spot = (col: number, row: number) => {
      const { x, y } = cellCenterOf(rooms.grid(), cell(col, row));
      return { x: x / 50, y: y / 50 };
    };
    const things = () => state.current.things ?? [];
    const floors = () => state.current.layers.filter((layer): layer is CellLayer => layer.kind === 'cell');
    const paved = () => Object.keys(floors().find(({ rooms: ofRooms }) => ofRooms)?.cells ?? {}).length;

    function drag(from: [number, number], to: [number, number], keys = BARE_HAND): unknown {
      rooms.down(spot(...from), keys);
      rooms.move(spot(...to), keys);
      return rooms.up();
    }
    function press(col: number, row: number): void {
      rooms.down(spot(col, row), BARE_HAND);
      rooms.up();
    }

    describe('a house with floors on posts', () => {
      const ground = () => sceneGroundOf(state.current);
      const heightAt = (col: number, row: number) => {
        const { x, y } = spot(col, row);
        return ground().heightAt(x, y);
      };
      const standingAt = (col: number, row: number) => rooms['built']().get(cell(col, row))!.thing;
      /** How high over the board the foot and the top of what is built on a cell stand. */
      const reachAt = (col: number, row: number) => {
        const thing = standingAt(col, row);
        const foot = groundLiftOfThing(thing, ground()) + thing.lift;
        return [foot, foot + thing.look.height].map((height) => Math.round(height * 100) / 100);
      };
      const fitAs = (kind: string) => {
        rooms.kindId.set(kind);
        expect(rooms.fit()).toBe(true);
      };
      const looksOf = (col: number, row: number) => standingAt(col, row).look.wallLook;

      it('has its floor within its walls alone, which reach down past it to the ground', () => {
        rooms.takeStyle('mattedHouse');
        drag([2, 2], [10, 10]);
        expect([heightAt(6, 6), heightAt(14, 6)]).toEqual([0.5, 0]);
        const { x, y } = spot(2, 6);
        expect([ground().heightAt(x - 0.3, y), ground().heightAt(x + 0.3, y)]).toEqual([0, 0.5]);
        expect(reachAt(2, 6)).toEqual([0, 2.5]);
      });

      it('has boards as high as its floor before what opens out of it, and nowhere else', () => {
        rooms.takeStyle('mattedHouse');
        drag([2, 2], [12, 10]);
        fitAs('parlour');
        const windows = things().filter(({ look }) => look.wallLook === 'window');
        expect(windows.length).toBeGreaterThan(0);
        const { x, y } = spot(7, 2);
        expect(looksOf(7, 2)).toBe('window');
        expect(ground().heightAt(x, y - 0.3)).toBe(0.5);
        expect(reachAt(7, 2)).toEqual([0.5, 2.5]);
        const south = spot(7, 10);
        expect(ground().heightAt(south.x, south.y + 0.35)).toBe(0);
        expect(reachAt(7, 10)).toEqual([0, 2.5]);
      });

      it('has those boards run on before the half of the wall beside that its paper doors reach over, and no further', () => {
        rooms.takeStyle('mattedHouse');
        drag([2, 2], [12, 10]);
        fitAs('parlour');
        const grid = rooms.grid();
        const built = rooms['built']();
        const isWindow = (one: number) => built.get(one)?.thing.look.wallLook === 'window';
        let halves = 0;
        for (const [one, sides] of floorsUnderWalls(state.current, grid)) {
          if (isWindow(one) || built.get(one)!.kind !== 'wall') continue;
          const outside = sides.filter(({ looksTo }) => looksTo === 'outside').map(({ rise }) => rise);
          const near = besideCell(grid, one).filter(isWindow).length;
          expect(outside.sort()).toEqual(near > 0 ? [0, 0.5] : [0]);
          halves += near;
        }
        expect(halves).toBe(2);
      });

      it('has panels in place of the paper doors that looked out where another room comes to lie, but not of one let in there after', () => {
        rooms.takeStyle('mattedHouse');
        drag([2, 6], [12, 12]);
        fitAs('parlour');
        expect(looksOf(7, 6)).toBe('window');
        rooms.unpick();
        drag([2, 1], [12, 6]);
        expect(looksOf(7, 6)).toBe('panel');
        rooms['pick'].set({ kind: 'wall', cell: cell(7, 6) });
        rooms.open('window');
        rooms.unpick();
        drag([12, 6], [16, 12]);
        expect([looksOf(12, 9), looksOf(7, 6)]).toEqual(['panel', 'window']);
      });

      it('has a room of it to cook in on the ground, all the tops of the walls level', () => {
        rooms.takeStyle('mattedHouse');
        drag([2, 2], [10, 10]);
        rooms.unpick();
        drag([10, 2], [18, 10]);
        fitAs('kitchen');
        expect([heightAt(14, 6), heightAt(6, 6)]).toEqual([0, 0.5]);
        for (const [col, row] of [
          [2, 6],
          [10, 6],
          [18, 6],
          [14, 2],
          [14, 10],
        ]) {
          expect([col, row, reachAt(col, row)[1]]).toEqual([col, row, 2.5]);
        }
        // The wall between the two stands on the edge of the higher floor.
        expect(reachAt(10, 6)[0]).toBe(0.5);
      });

      it('has panels between two of its rooms side by side, paper doors up from one on the ground, and plaster where one is gone', () => {
        rooms.takeStyle('mattedHouse');
        drag([2, 2], [10, 10]);
        rooms.unpick();
        drag([10, 2], [18, 10]);
        expect([looksOf(10, 6), looksOf(2, 6), looksOf(18, 6)]).toEqual(['panel', '', '']);
        fitAs('kitchen');
        expect(looksOf(10, 6)).toBe('window');
        expect(reachAt(10, 6)).toEqual([0.5, 2.5]);
        fitAs('bedroom');
        expect(looksOf(10, 6)).toBe('panel');
        rooms.remove();
        expect(looksOf(10, 6)).toBe('');
        expect(reachAt(10, 6)).toEqual([0, 2.5]);
      });

      it('has the walls of a room on the ground made taller with their tops level, those on the edge of the floor beside it as well', () => {
        rooms.takeStyle('mattedHouse');
        drag([2, 2], [10, 10]);
        rooms.unpick();
        drag([10, 2], [18, 10]);
        fitAs('kitchen');
        expect(rooms.roomHeight()).toBe(2.5);
        rooms.raise(3);
        expect([reachAt(10, 6)[1], reachAt(18, 6)[1], reachAt(14, 2)[1]]).toEqual([3, 3, 3]);
        expect(rooms.roomHeight()).toBe(3);
        expect(reachAt(2, 6)[1]).toBe(2.5);
      });

      it('goes along with its floor as it is moved, and leaves the ground as it was once it is gone', () => {
        rooms.takeStyle('mattedHouse');
        drag([2, 2], [8, 8]);
        rooms.nudge(6, 0);
        expect([heightAt(5, 5), heightAt(11, 5)]).toEqual([0, 0.5]);
        expect(reachAt(8, 5)).toEqual([0, 2.5]);
        rooms.remove();
        expect(heightAt(11, 5)).toBe(0);
        state.undo();
        expect(heightAt(11, 5)).toBe(0.5);
      });

      it('has a storey laid over it on the tops of its walls, whose own are all of one height, and eaves over what opens out', () => {
        rooms.takeStyle('mattedHouse');
        drag([2, 2], [10, 10]);
        fitAs('kitchen');
        rooms.unpick();
        drag([10, 2], [18, 10]);
        fitAs('parlour');
        const storeys = TestBed.inject(MapEditorStoreys);
        storeys.add(true);
        expect(storeys.inHand().floorAt).toBe(2.5);
        const walls = things().filter(({ look }) => look.model !== 'prop_tileEaves');
        expect([...new Set(walls.map(({ look }) => look.height))]).toEqual([2]);
        const eaves = things().filter(({ look }) => look.model === 'prop_tileEaves');
        expect(eaves.length).toBeGreaterThan(3);
        expect(eaves.every(({ lift, y }) => lift < 0 && y < spot(14, 3).y)).toBe(true);
        const laid = new Set(Object.values(floors()[0].cells).map((fill) => fill.type === 'texture' && fill.textureId));
        expect([...laid]).toEqual(['tatami']);
        rooms.takeStyle('mattedHouse');
        drag([4, 4], [8, 8]);
        expect(floors()[0].raised).toBeUndefined();
      });

      it('lies on the ground once it is built again as a house that does', () => {
        rooms.takeStyle('mattedHouse');
        drag([2, 2], [10, 10]);
        rooms.restyle('timberHouse');
        expect([heightAt(6, 6), ...reachAt(2, 6)]).toEqual([0, 0, 2]);
      });

      it('is come into by a door of lattice, and has doors of paper between its rooms', () => {
        rooms.takeStyle('mattedHouse');
        drag([2, 2], [10, 10]);
        rooms.unpick();
        drag([10, 2], [18, 10]);
        const doorAt = (col: number, row: number) => {
          rooms['pick'].set({ kind: 'wall', cell: cell(col, row) });
          rooms.open('door');
          return rooms.doorKind();
        };
        expect([doorAt(6, 10), doorAt(10, 6)]).toEqual(['door_lattice', 'door_fusuma']);
      });

      it('has a door between two of its rooms go along as one of them is laid on the ground, on the edge of the floor of the other', () => {
        rooms.takeStyle('mattedHouse');
        drag([2, 2], [10, 10]);
        const hang = (col: number, row: number) => {
          rooms['pick'].set({ kind: 'wall', cell: cell(col, row) });
          rooms.open('door');
          rooms.unpick();
        };
        const kindAt = (col: number, row: number) => doorKindAt(rooms['built'](), cell(col, row));
        hang(10, 6);
        expect([kindAt(10, 6), ...reachAt(10, 6)]).toEqual(['door_lattice', 0.5, 2.5]);
        drag([10, 2], [18, 10]);
        expect(kindAt(10, 6)).toBe('door_fusuma');
        fitAs('kitchen');
        expect([kindAt(10, 6), ...reachAt(10, 6)]).toEqual(['door_lattice', 0.5, 2.5]);
        // One hung there afterwards stands on the same edge, as does the wall it is taken out of again.
        rooms.unpick();
        hang(10, 4);
        expect([kindAt(10, 4), ...reachAt(10, 4)]).toEqual(['door_lattice', 0.5, 2.5]);
        rooms['pick'].set({ kind: 'wall', cell: cell(10, 4) });
        rooms.open('wall');
        expect(reachAt(10, 4)).toEqual([0.5, 2.5]);
      });
    });

    it('lets windows into a classroom across from its passage, and has the class look along that', () => {
      rooms.takeStyle('school');
      drag([3, 3], [15, 11]);
      const door = cell(6, 11);
      rooms['pick'].set({ kind: 'wall', cell: door });
      rooms.open('door');
      press(8, 7);
      rooms.kindId.set('classroom');
      expect(rooms.fit()).toBe(true);
      const looks = (row: number) =>
        [5, 7, 9, 11, 13].map((col) => rooms['built']().get(cell(col, row))!.thing.look.wallLook);
      expect(looks(3)).toEqual(['window', 'window', 'window', 'window', 'window']);
      expect(looks(11).includes('window')).toBe(false);
      const [board] = things().filter(({ look }) => look.model === 'prop_blackboard');
      expect(board.x).toBeGreaterThan(spot(12, 7).x);
      const desks = things().filter(({ look }) => look.model === 'prop_schoolDesk');
      expect(desks.length).toBeGreaterThan(8);
      expect(desks.every(({ x }) => x < board.x)).toBe(true);
    });

    it('leaves clear on a storey where a stair of the one under it comes up, and where whoever climbs it steps off', () => {
      rooms.takeStyle('mansion');
      drag([3, 2], [17, 15]);
      const at = spot(9, 8);
      const stair = { ...bundledThing(placeableModelOf('prop_grandStair')!, 'stair'), id: 'stair', ...at };
      state.applyCommitted((scene) => {
        scene.things = [...(scene.things ?? []), stair];
      });
      TestBed.inject(MapEditorStoreys).add(true);
      expect(state.storey()).toBe(2);
      press(5, 12);
      const head = at.y - stair.depth / 2;
      for (let time = 0; time < 6; time++) {
        rooms.kindId.set(['drawingRoom', 'diningRoom', 'billiardRoom'][time % 3]);
        expect(rooms.fit()).toBe(true);
        const standing = things().filter(({ fitting, lift }) => fitting && lift < 1);
        expect(standing.length).toBeGreaterThan(0);
        const isOver = ({ x, y }: { x: number; y: number }) =>
          Math.abs(x - at.x) < stair.width / 2 && y > head - 0.6 && y < at.y + stair.depth / 2;
        expect(standing.filter(isOver)).toEqual([]);
      }
    });

    it('has the windows of a classroom be wall again where a passage is laid past them', () => {
      rooms.takeStyle('school');
      drag([3, 6], [15, 14]);
      rooms.kindId.set('classroom');
      rooms.fit();
      const windows = () => things().filter(({ look }) => look.wallLook === 'window').length;
      expect(windows()).toBeGreaterThan(0);
      rooms.unpick();
      drag([3, 2], [15, 6]);
      drag([15, 6], [19, 14]);
      drag([3, 14], [15, 17]);
      expect(windows()).toBe(0);
      state.undo();
      state.undo();
      state.undo();
      expect(windows()).toBeGreaterThan(0);
    });

    it('has them be wall again on a storey over the ground as well', () => {
      state.addStorey();
      rooms.takeStyle('mansion');
      drag([3, 3], [11, 12]);
      rooms.kindId.set('bedroom');
      rooms.fit();
      const along = () => [5, 6, 7, 8, 9, 10].map((row) => rooms['built']().get(cell(11, row))?.thing.look.wallLook);
      expect(along()).toContain('window');
      rooms.unpick();
      drag([11, 3], [19, 12]);
      expect(along()).not.toContain('window');
    });

    it('builds a room from corner to corner with its floor, picked at once, as one step of the history', () => {
      rooms.down(spot(4, 4), BARE_HAND);
      rooms.move(spot(11, 9), BARE_HAND);
      expect(rooms.draft()).toEqual({ col: 4, row: 4, width: 8, height: 6 });
      expect(things()).toEqual([]);
      expect(rooms.up()).toBe('done');

      expect(rooms.draft()).toBeNull();
      expect(rooms.room()?.cells.size).toBe(24);
      expect(rooms.style().id).toBe(rooms.roomStyle().id);
      expect(paved()).toBe(48 - spare);
      state.undo();
      expect(things()).toEqual([]);
      expect(paved()).toBe(0);
      expect(rooms.room()).toBeNull();
      state.redo();
      expect(rooms.room()?.cells.size).toBe(24);
    });

    it('builds none too small to be one, and lays no floor where none is asked for', () => {
      expect(drag([4, 4], [5, 9])).toBe('tooSmall');
      expect(things()).toEqual([]);
      rooms.laysFloor.set(false);
      drag([4, 4], [8, 8]);
      expect(rooms.room()).not.toBeNull();
      expect(rooms.hasFloor()).toBe(false);
      rooms.toggleFloor();
      expect(rooms.hasFloor()).toBe(true);
      rooms.toggleFloor();
      expect(rooms.hasFloor()).toBe(false);
    });

    it('moves a room with what stands in it and its floor, and leaves the ground under it as it was', () => {
      state.applyCommitted((scene) => {
        const grass = { id: 'g', kind: 'cell', name: 'grass', visible: true, locked: false, opacity: 1 } as const;
        scene.layers.push({ ...grass, cells: { '6,6': GRASS } });
      });
      drag([4, 4], [10, 9]);
      state.applyCommitted((scene) => {
        const barrel = bundledThing(placeableModelOf('prop_barrel')!, 'barrel');
        scene.things = [...(scene.things ?? []), { ...barrel, id: 'barrel', ...spot(7, 7) }];
      });
      const before = things();

      rooms.down(spot(6, 6), BARE_HAND);
      rooms.move(spot(10, 8), BARE_HAND);
      rooms.move(spot(12, 10), BARE_HAND);
      expect(rooms.up()).toBe('done');

      const barrel = things().find(({ id }) => id === 'barrel')!;
      expect(barrel.x).toBeCloseTo(spot(13, 11).x, 6);
      expect(barrel.y).toBeCloseTo(spot(13, 11).y, 6);
      expect(rooms.room()?.cells.has(cell(12, 10))).toBe(true);
      expect(paved()).toBe(42 - spare);
      expect(floors().find(({ name }) => name === 'grass')?.cells).toEqual({ '6,6': GRASS });
      state.undo();
      expect(things()).toEqual(before);
      expect(rooms.room()).toBeNull();
    });

    it('puts a room back where moving it is called off, and moves nothing for a press alone', () => {
      drag([4, 4], [10, 9]);
      const [before, floor] = [things(), JSON.stringify(floors())];
      rooms.down(spot(6, 6), BARE_HAND);
      rooms.move(spot(12, 10), BARE_HAND);
      expect(things()).not.toEqual(before);
      expect(rooms.callOff()).toBe(true);
      expect(things()).toBe(before);
      expect(JSON.stringify(floors())).toBe(floor);

      press(6, 6);
      expect(rooms.room()).not.toBeNull();
      expect(things()).toBe(before);
    });

    it('makes a cell of wall pressed a window, a door and a wall again', () => {
      drag([4, 4], [11, 10]);
      press(7, 4);
      expect(rooms.wall()?.opening).toBe('wall');
      for (const opening of ['window', 'door', 'arch', 'wall'] as const) {
        rooms.open(opening);
        expect(rooms.wall()?.opening).toBe(opening);
        expect(rooms.pickedThing()).not.toBeNull();
      }
      rooms.open('gap');
      expect(rooms.wall()).toBeNull();
      press(7, 7);
      expect(rooms.room()).toBeNull();
    });

    it('hangs another kind of door where one is picked, turns it round, and hangs the one of its walls again', () => {
      drag([4, 4], [11, 10]);
      press(7, 4);
      expect(rooms.doorKind()).toBeUndefined();
      rooms.hang('door_pressure');
      expect(rooms.wall()?.opening).toBe('door');
      expect(rooms.doorKind()).toBe('door_pressure');
      const { turn } = rooms.pickedThing()!;
      rooms.turnDoorRound();
      expect((rooms.pickedThing()!.turn - turn + 360) % 360).toBe(180);
      rooms.hang('door_iris');
      expect((rooms.pickedThing()!.turn - turn + 360) % 360).toBe(180);
      rooms.hang(null);
      expect(rooms.doorKind()).toBeNull();
      expect(rooms.wallStyle()?.id).toBe(rooms.style().id);
      state.undo();
      expect(rooms.doorKind()).toBe('door_iris');
    });

    it('starts a room on a wall of another, which the two share, and another inside with Shift', () => {
      drag([2, 3], [8, 9]);
      drag([8, 3], [14, 9]);
      press(4, 6);
      const [left] = [rooms.room()!.cells.size];
      press(11, 6);
      expect(rooms.room()!.cells.size).toBe(left);

      drag([4, 5], [7, 8], { shift: true, alt: false });
      press(3, 4);
      expect(rooms.room()!.cells.size).toBeLessThan(left);
    });

    it('shares the wall of the room it is drawn right beside, but where Alt leaves the hand free', () => {
      drag([2, 2], [8, 9]);
      const walls = rooms['built']().size;
      rooms.unpick();
      drag([9, 2], [15, 9]);
      expect(rooms.roomBox()).toEqual({ col: 8, row: 2, width: 8, height: 8 });
      const shared = rooms['built']().size;
      state.undo();
      expect(rooms['built']().size).toBe(walls);
      rooms.unpick();
      rooms.down(spot(9, 2), { shift: false, alt: true });
      rooms.move(spot(15, 9), { shift: false, alt: true });
      rooms.up();
      expect(rooms.roomBox()).toMatchObject({ col: 9, width: 7 });
      expect(rooms['built']().size).toBeGreaterThan(shared);
      // One drawn further off is left where it is.
      rooms.unpick();
      drag([2, 11], [8, 16]);
      expect(rooms.roomBox()).toMatchObject({ row: 11, height: 6 });
    });

    it('draws a wall along the way of the hand and takes it away again', () => {
      state.tool.set('wall');
      drag([3, 5], [12, 5]);
      const drawn = things();
      const isWall = (col: number, row: number) => {
        rooms.hover(spot(col, row));
        return rooms.under() === 'wall';
      };
      const covered = drawn.reduce((sum, { width, depth }) => sum + width * depth, 0);
      expect(covered).toBeGreaterThanOrEqual(10);
      expect([isWall(3, 5), isWall(12, 5), isWall(3, 9)]).toEqual([true, true, false]);

      drag([3, 5], [5, 5], { shift: false, alt: true });
      expect([isWall(3, 5), isWall(5, 5), isWall(12, 5)]).toEqual([false, false, true]);
      state.undo();
      expect(things()).toEqual(drawn);

      const commit = vi.spyOn(state, 'endGesture');
      drag([5, 9], [7, 9], { shift: false, alt: true });
      rooms.clearsWalls.set(true);
      drag([5, 9], [7, 9]);
      expect(commit).not.toHaveBeenCalled();
      expect(things()).toEqual(drawn);
    });

    it('builds a room picked in another style, and does not take a style taken up for the next one as changing it', () => {
      drag([4, 4], [11, 10]);
      const before = things();
      const other = ROOM_STYLES.find(({ wall }) => wall !== rooms.style().wall)!;
      rooms.restyle(other.id);
      expect(rooms.roomStyle().id).toBe(other.id);
      expect(rooms.roomHeight()).toBe(other.height);
      rooms.raise(4);
      expect(rooms.roomHeight()).toBe(4);
      state.undo();
      state.undo();
      expect(things()).toEqual(before);

      rooms.takeStyle(other.id);
      expect(rooms.room()).toBeNull();
      expect(things()).toEqual(before);
    });

    it('turns a room into a ruin and back, its furniture staying where it stands and its floor going with it, each as one step', () => {
      rooms.takeStyle('mansion');
      drag([2, 2], [13, 13]);
      rooms.kindId.set('diningRoom');
      expect(rooms.fit()).toBe(true);
      const before = things();
      const floorAt = () => {
        const fill = floors().find(({ rooms: ofRooms }) => ofRooms)!.cells['6,6'];
        return fill.type === 'texture' ? fill.textureId : '';
      };
      expect(floorAt()).toBe('crimson_carpet');

      rooms.ruin(true);
      expect(rooms.roomStyle().id).toBe('mansionRuin');
      expect(floorAt()).toBe('rotten_planks');
      expect(rooms.isFitted()).toBe(true);
      const table = (all = things()) => all.find(({ look }) => /longTable$/.test(look.model))!;
      expect([table().look.model, table().x, table().y]).toEqual(['aged_longTable', table(before).x, table(before).y]);
      state.undo();
      expect([things(), floorAt()]).toEqual([before, 'crimson_carpet']);
      state.redo();

      rooms.ruin(false);
      expect([rooms.roomStyle().id, floorAt()]).toEqual(['mansion', 'crimson_carpet']);
      expect(things()).toHaveLength(before.length);

      rooms.restyle('mudHouse');
      const plain = things();
      rooms.ruin(true);
      expect(things()).toBe(plain);
    });

    it('leaves a ruin one in another style known so, and clears it of what came down in it where the style is not', () => {
      const debris = /^prop_(fallenCeiling|floorHole|leafDrift|glassShards|toppledShelf|wallIvy)$/;
      const models = () => things().map(({ look }) => look.model);
      rooms.takeStyle('mansion');
      drag([2, 2], [13, 13]);
      rooms.kindId.set('diningRoom');
      rooms.fit();
      rooms.ruin(true);
      expect(models().some((model) => debris.test(model))).toBe(true);

      rooms.restyle('school');
      expect(rooms.roomStyle().id).toBe('schoolRuin');
      expect(models().some((model) => model.startsWith('aged_'))).toBe(true);
      rooms.restyle('mudHouse');
      expect(rooms.roomStyle().id).toBe('mudHouse');
      expect(models().filter((model) => debris.test(model) || model.startsWith('aged_'))).toEqual([]);
      expect(models()).toContain('prop_longTable');
    });

    it('builds rooms as ruins where asked to, in a style known so, and as they are lived in otherwise', () => {
      rooms.isRuin.set(true);
      rooms.takeStyle('mansion');
      expect([rooms.style().id, rooms.livedStyle().id]).toEqual(['mansionRuin', 'mansion']);
      drag([2, 2], [10, 10]);
      expect(rooms.roomStyle().id).toBe('mansionRuin');
      rooms.takeStyle('mudHouse');
      expect(rooms.style().id).toBe('mudHouse');
    });

    it('fits a room out in a kind chosen or by lot, sets it out anew, and clears it again', () => {
      drag([2, 2], [13, 13]);
      const bare = things();
      expect(rooms.isFitted()).toBe(false);
      expect(rooms.fit()).toBe(true);
      expect(rooms.kindByLot()).not.toBeNull();
      expect(rooms.isFitted()).toBe(true);
      expect(things().length).toBeGreaterThan(bare.length);
      rooms.bare();
      expect(rooms.isFitted()).toBe(false);
      expect(things()).toEqual(bare);
    });

    it('steps a room by the arrows, and takes it off the map with its floor', () => {
      drag([4, 4], [10, 9]);
      expect(rooms.nudge(1, 0)).toBe(true);
      expect(rooms.nudge(0, 1)).toBe(true);
      expect(rooms.room()).not.toBeNull();
      expect(rooms.remove()).toBe(true);
      expect(things()).toEqual([]);
      expect(paved()).toBe(0);
      expect(rooms.remove()).toBe(false);
    });

    it('leaves the last room moved as it is where it would go off the board', () => {
      drag([2, 2], [8, 8]);
      const before = things();
      rooms.down(spot(5, 5), BARE_HAND);
      rooms.move({ x: -4, y: 5 }, BARE_HAND);
      rooms.up();
      expect(things()).toBe(before);
    });
  }
);
