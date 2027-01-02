import { TestBed } from '@angular/core/testing';
import { raisedCellsOf } from '@axe/domain/map-editor/raised-floor';
import { builtOn } from '@axe/domain/map-editor/rooms';
import type { FunctionLayer } from '@axe/domain/map-editor/scene';
import { sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import { deserializeScene, serializeScene } from '@axe/domain/map-editor/serialize';
import { sewerGroundOf } from '@axe/domain/map-editor/sewer-laying';
import { cellCenterOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorSewerToolComponent } from '@axe/features/map-editor/editor/map-editor-sewer-tool.component';
import { MapEditorSewers } from '@axe/features/map-editor/editor/map-editor-sewers';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'MapEditorSewers on a grid of kind %s',
  (gridType) => {
    let state: MapEditorState;
    let sewers: MapEditorSewers;
    let rooms: MapEditorRooms;

    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [...TEST_PROVIDERS, MapEditorState, MapEditorRooms, MapEditorSewers],
      });
      state = TestBed.inject(MapEditorState);
      sewers = TestBed.inject(MapEditorSewers);
      rooms = TestBed.inject(MapEditorRooms);
      state.newScene(34, 28, 50, 'transparent');
      state.setGridType(gridType);
      state.tool.set('sewer');
    });

    const spot = (col: number, row: number) => {
      const { x, y } = cellCenterOf(sewers.grid(), cellIndexOf(sewers.grid(), col, row));
      return { x: x / 50, y: y / 50 };
    };
    const draw = (from: [number, number], to: [number, number]) => {
      sewers.down(spot(...from));
      sewers.move(spot(...to));
      return sewers.up();
    };
    const ground = () => sewerGroundOf(state.current, sewers.grid());
    /** A way along this board that runs straight from cell to cell. */
    const isAcross = gridType === GridType.HEX_HORIZONTAL;
    const end: [number, number] = isAcross ? [24, 12] : [12, 22];

    it('digs a stretch as one step of the history, its walkways over the water and that over its bed', () => {
      expect(draw([12, 12], end)).toBe('done');
      const { water, floor, built } = ground();
      expect(water.size).toBeGreaterThan(10);
      const raised = raisedCellsOf(state.current.layers, sewers.grid());
      const walked = [...floor].filter((cell) => !water.has(cell) && !built.has(cell));
      expect(walked.length).toBeGreaterThan(20);
      expect(walked.every((cell) => raised.get(cell) === 1)).toBe(true);
      expect([...water].every((cell) => raised.get(cell) === 0.4)).toBe(true);
      const surface = sceneGroundOf(state.current);
      const [wet] = water;
      const { x, y } = cellCenterOf(sewers.grid(), wet);
      expect(surface.heightAt(x / 50, y / 50)).toBeCloseTo(0.4, 1);
      const [layer] = state.current.layers.filter((one): one is FunctionLayer => one.kind === 'function');
      expect(layer.spec.ambience).toMatchObject({ kind: 'water', surfaceHeight: 0.75 });
      expect((state.current.things ?? []).some(({ look }) => look.wallLook === 'grate')).toBe(true);
      expect((state.current.things ?? []).some(({ look }) => look.light.enabled)).toBe(true);

      state.undo();
      expect(ground().water.size + ground().built.size).toBe(0);
    });

    it('opens into a room of its own kind, whose floor lies as high as its walkways do', () => {
      rooms.takeStyle('sewer');
      rooms.down(spot(8, 4), { shift: false, alt: false });
      rooms.move(spot(17, 12), { shift: false, alt: false });
      rooms.up();
      const before = ground();
      draw([12, 8], end);
      const after = ground();
      const opened = [...before.built].filter((cell) => !after.built.has(cell));
      expect(opened.length).toBeGreaterThan(2);
      const raised = raisedCellsOf(state.current.layers, sewers.grid());
      expect([...after.floor].filter((cell) => !after.built.has(cell)).every((cell) => raised.get(cell)! >= 0.4)).toBe(
        true
      );
    });

    it('is joined to the one dug before once the map was put away and opened again', () => {
      draw([12, 12], end);
      const opened = deserializeScene(serializeScene(state.whole))!;
      expect(sewerGroundOf(opened, sewers.grid()).water.size).toBe(ground().water.size);
      expect(builtOn(opened.things ?? [], sewers.grid()).size).toBe(ground().built.size);
    });

    it('digs nothing for a press alone, and leaves the map as it is where it is called off', () => {
      expect(draw([12, 12], [12, 12])).toBeNull();
      sewers.down(spot(12, 12));
      sewers.move(spot(...end));
      expect(sewers.draft()!.edge.length).toBeGreaterThan(0);
      expect(sewers.callOff()).toBe(true);
      expect([sewers.up(), sewers.draft(), ground().floor.size]).toEqual([null, null, 0]);
    });
  }
);

describe('what a sewer is dug by', () => {
  it('takes up the width pressed for the next stretch, and shows which is in hand', async () => {
    TestBed.configureTestingModule({
      imports: [MapEditorSewerToolComponent],
      providers: [...TEST_PROVIDERS, MapEditorState, MapEditorRooms, MapEditorSewers],
    });
    const fixture = TestBed.createComponent(MapEditorSewerToolComponent);
    await fixture.whenStable();
    const button = (id: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
        `[data-testid="map-editor-sewer-width-${id}"]`
      )!;
    expect(button('ordinary').getAttribute('aria-pressed')).toBe('true');
    button('wide').click();
    await fixture.whenStable();
    expect(TestBed.inject(MapEditorSewers).width()).toBe('wide');
    expect(button('wide').getAttribute('aria-pressed')).toBe('true');
  });
});
