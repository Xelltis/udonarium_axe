import { TestBed } from '@angular/core/testing';
import { ROOM_STYLES } from '@axe/domain/map-editor/room-styles';
import type { CellLayer, FillStyle } from '@axe/domain/map-editor/scene';
import { sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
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
      const heightAt = (col: number, row: number) => {
        const { x, y } = spot(col, row);
        return sceneGroundOf(state.current).heightAt(x, y);
      };
      /** How high over the board the top of what is built on a cell stands. */
      const topAt = (col: number, row: number) => {
        const { thing } = rooms['built']().get(cell(col, row))!;
        return heightAt(col, row) + thing.lift + thing.look.height;
      };
      const fitAs = (kind: string) => {
        rooms.kindId.set(kind);
        expect(rooms.fit()).toBe(true);
      };

      it('lies over the ground with its walls, and a room of it to cook in on the ground, all their tops level', () => {
        rooms.takeStyle('mattedHouse');
        drag([2, 2], [10, 10]);
        expect([heightAt(5, 5), heightAt(2, 5), heightAt(14, 5)]).toEqual([0.5, 0.5, 0]);
        fitAs('parlour');
        drag([10, 2], [18, 10]);
        fitAs('kitchen');
        expect([heightAt(14, 5), heightAt(18, 6), heightAt(10, 6), heightAt(5, 5)]).toEqual([0, 0, 0.5, 0.5]);
        for (const [col, row] of [
          [2, 6],
          [10, 6],
          [18, 6],
          [14, 2],
          [14, 10],
        ]) {
          expect([col, row, topAt(col, row)]).toEqual([col, row, 2.5]);
        }
      });

      it('has the walls of a room on the ground made taller with their tops level, those on the edge of the floor beside it as well', () => {
        rooms.takeStyle('mattedHouse');
        drag([2, 2], [10, 10]);
        rooms.unpick();
        drag([10, 2], [18, 10]);
        fitAs('kitchen');
        expect(rooms.roomHeight()).toBe(2.5);
        rooms.raise(3);
        expect([topAt(10, 6), topAt(18, 6), topAt(14, 2)]).toEqual([3, 3, 3]);
        expect(rooms.roomHeight()).toBe(3);
        expect(topAt(2, 6)).toBe(2.5);
      });

      it('goes along with its floor as it is moved, and leaves the ground as it was once it is gone', () => {
        rooms.takeStyle('mattedHouse');
        drag([2, 2], [8, 8]);
        rooms.nudge(6, 0);
        expect([heightAt(4, 5), heightAt(11, 5)]).toEqual([0, 0.5]);
        rooms.remove();
        expect(heightAt(11, 5)).toBe(0);
        state.undo();
        expect(heightAt(11, 5)).toBe(0.5);
      });

      it('leaves the wall it shared on the ground once only a room on the ground is left there', () => {
        rooms.takeStyle('mattedHouse');
        drag([10, 2], [18, 10]);
        fitAs('kitchen');
        rooms.unpick();
        drag([2, 2], [10, 10]);
        expect(heightAt(10, 6)).toBe(0.5);
        expect(topAt(10, 6)).toBe(2.5);
        rooms.remove();
        expect(heightAt(10, 6)).toBe(0);
        expect(topAt(10, 6)).toBe(2.5);
      });

      it('has a storey laid over it on the tops of its walls, whose own are all of one height, and none of its floor of earth', () => {
        rooms.takeStyle('mattedHouse');
        drag([2, 2], [10, 10]);
        fitAs('kitchen');
        rooms.unpick();
        drag([10, 2], [18, 10]);
        fitAs('parlour');
        const storeys = TestBed.inject(MapEditorStoreys);
        storeys.add(true);
        expect(storeys.inHand().floorAt).toBe(2.5);
        expect([...new Set(things().map(({ look }) => look.height))]).toEqual([2]);
        const laid = new Set(Object.values(floors()[0].cells).map((fill) => fill.type === 'texture' && fill.textureId));
        expect([...laid].sort()).toEqual(['tatami', 'veranda_boards']);
        rooms.takeStyle('mattedHouse');
        drag([4, 4], [8, 8]);
        expect(floors()[0].raised).toBeUndefined();
      });

      it('lies on the ground once it is built again as a house that does', () => {
        rooms.takeStyle('mattedHouse');
        drag([2, 2], [10, 10]);
        rooms.restyle('timberHouse');
        expect([heightAt(5, 5), topAt(2, 6)]).toEqual([0, 2]);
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
