import { TestBed } from '@angular/core/testing';
import { PYRAMID_TIERS, type PyramidTiers } from '@axe/domain/map-editor/pyramid-making';
import { builtKindOf } from '@axe/domain/map-editor/rooms';
import { sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import { cellCenterOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { MapEditorGardens } from '@axe/features/map-editor/editor/map-editor-gardens';
import { MapEditorPyramidToolComponent } from '@axe/features/map-editor/editor/map-editor-pyramid-tool.component';
import { MapEditorPyramids } from '@axe/features/map-editor/editor/map-editor-pyramids';
import { MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'MapEditorPyramids on a grid of kind %s',
  (gridType) => {
    let state: MapEditorState;
    let pyramids: MapEditorPyramids;

    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [...TEST_PROVIDERS, MapEditorState, MapEditorRooms, MapEditorPyramids, MapEditorGardens],
      });
      state = TestBed.inject(MapEditorState);
      pyramids = TestBed.inject(MapEditorPyramids);
      state.newScene(40, 36, 50, 'transparent');
      state.setGridType(gridType);
      state.tool.set('pyramid');
    });

    const middle = () => {
      const { x, y } = cellCenterOf(pyramids.grid(), cellIndexOf(pyramids.grid(), 19, 17));
      return { x: x / 50, y: y / 50 };
    };
    const build = (reach: number, way: readonly [number, number] = [0, 1]) => {
      const { x, y } = middle();
      pyramids.down({ x, y });
      pyramids.move({ x: x + way[0] * reach, y: y + way[1] * reach });
      return pyramids.up();
    };
    const heightAt = (dx: number, dy: number) =>
      sceneGroundOf(state.current).heightAt(middle().x + dx, middle().y + dy);

    it.each([...PYRAMID_TIERS])('is %s steps one upon the other, as one step of the history', (tiers: PyramidTiers) => {
      pyramids.tiers.set(tiers);
      expect(build(10)).toBe('done');
      const along = Array.from({ length: 105 }, (_, at) => heightAt(10.4 - at * 0.1, 0.1));
      const levels = [...new Set(along)];
      expect(levels).toEqual(Array.from({ length: tiers }, (_, tier) => (tier + 1) * levels[0]));
      expect(levels[0]).toBeGreaterThanOrEqual(0.5);
      expect(levels[0]).toBeLessThanOrEqual(1);
      expect(heightAt(-11, 0)).toBe(0);
      state.undo();
      expect(heightAt(0, 0)).toBe(0);
      expect(state.current.things ?? []).toHaveLength(0);
    });

    it('is climbed by a stair on the side it was drawn to, no step of it over a foot can go, up to its top', () => {
      for (const [dx, dy] of [
        [0, 1],
        [1, 0],
        [0, -1],
        [-1, 0],
      ] as const) {
        expect(build(8, [dx, dy])).toBe('done');
        let under = 0;
        for (let out = 11; out >= 2.9; out -= 0.04) {
          const here = heightAt(dx * out, dy * out);
          expect(here - under).toBeLessThan(0.3);
          expect(here).toBeGreaterThanOrEqual(under);
          under = here;
        }
        expect(under).toBeCloseTo(heightAt(0, 0));
        expect(under).toBeGreaterThanOrEqual(7 * 0.5);
        state.undo();
      }
    });

    it('has a shrine on its top come into from the stair, something standing in it, or none where that is not asked for', () => {
      build(8);
      const things = state.current.things!;
      const doors = things.filter((thing) => builtKindOf(thing) === 'door');
      expect(doors.map(({ look }) => bundledNameOf(look.model))).toEqual(['door_templeway']);
      expect(doors[0].y).toBeGreaterThan(middle().y + 0.5);
      expect(Math.abs(doors[0].x - middle().x)).toBeLessThan(0.6);
      expect(things.some(({ look }) => bundledNameOf(look.model) === 'prop_shrineBase')).toBe(true);
      state.undo();
      pyramids.hasShrine.set(false);
      build(8);
      expect(state.current.things ?? []).toHaveLength(0);
    });

    it('stands on the ground as high as that is under its middle', () => {
      build(8);
      const top = heightAt(0, 0);
      pyramids.tiers.set(3);
      pyramids.hasShrine.set(false);
      expect(build(3)).toBe('done');
      expect(heightAt(0, 0) - top).toBeCloseTo(3);
    });

    it('has a jungle drawn over it grow round it, and nothing of that on it or before its stair', () => {
      pyramids.tiers.set(5);
      build(6);
      const before = new Set(state.current.things!.map(({ id }) => id));
      const gardens = TestBed.inject(MapEditorGardens);
      gardens.takeKind('jungle');
      gardens.takeThickness(3);
      gardens.down({ x: 2, y: 2 }, true);
      gardens.move({ x: 32, y: 28 });
      expect(gardens.up()).toBe('done');
      // Laid out over and over, what grows there elsewhere each time.
      for (let time = 0; time < 12; time++) {
        const grown = state.current.things!.filter(({ id }) => !before.has(id));
        expect(grown.length).toBeGreaterThan(60);
        const over = grown.filter(({ x, y }) => heightAt(x - middle().x, y - middle().y) > 0);
        expect(over.map(({ look, x, y }) => [look.model, x, y])).toEqual([]);
        // Whatever has to be walked round leaves a cell to go along the foot of it by.
        const near = grown.filter(({ look }) => look.blocksClimb);
        expect(near.length).toBeGreaterThan(10);
        for (const { x, y, width, depth } of near) {
          const far = Math.max(Math.abs(x - middle().x), Math.abs(y - middle().y)) - Math.max(width, depth) / 2;
          expect(far).toBeGreaterThan(7);
        }
        gardens.relay();
      }
    });

    it('is not built too small for its steps, nor where any of it lies off the board', () => {
      expect(build(2)).toBe('tooSmall');
      expect(build(13)).toBe('done');
      state.undo();
      pyramids.down({ x: 4.5, y: 4.5 });
      pyramids.move({ x: 4.5, y: 12.5 });
      expect(pyramids.draft()!.isTooSmall).toBe(true);
      expect(pyramids.up()).toBe('offBoard');
      pyramids.down(middle());
      pyramids.move({ x: middle().x, y: middle().y + 8 });
      expect(pyramids.callOff()).toBe(true);
      expect([pyramids.up(), state.current.things ?? []]).toEqual([null, []]);
    });
  }
);

describe('what a pyramid is built with', () => {
  it('is of as many steps as are pressed, and with a shrine or none', async () => {
    TestBed.configureTestingModule({
      imports: [MapEditorPyramidToolComponent],
      providers: [...TEST_PROVIDERS, MapEditorState, MapEditorRooms, MapEditorPyramids],
    });
    const fixture = TestBed.createComponent(MapEditorPyramidToolComponent);
    await fixture.whenStable();
    const find = <T extends HTMLElement>(id: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="map-editor-pyramid-${id}"]`)!;
    find<HTMLButtonElement>('tiers-9').click();
    find<HTMLInputElement>('shrine').click();
    await fixture.whenStable();
    const pyramids = TestBed.inject(MapEditorPyramids);
    expect([pyramids.tiers(), pyramids.hasShrine()]).toEqual([9, false]);
    expect(find('tiers-9').getAttribute('aria-pressed')).toBe('true');
  });
});
