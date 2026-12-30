import { TestBed } from '@angular/core/testing';
import { sceneReliefChunks } from '@axe/domain/map-editor/relief';
import { deserializeScene, serializeScene } from '@axe/domain/map-editor/serialize';
import { cellCenterOf, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorSteps } from '@axe/features/map-editor/editor/map-editor-steps';

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'MapEditorSteps on a grid of kind %s',
  (gridType) => {
    let state: MapEditorState;
    let steps: MapEditorSteps;

    beforeEach(() => {
      TestBed.configureTestingModule({ providers: [MapEditorState, MapEditorSteps] });
      state = TestBed.inject(MapEditorState);
      steps = TestBed.inject(MapEditorSteps);
      state.newScene(20, 15, 50, 'transparent');
      state.setGridType(gridType);
      state.tool.set('steps');
    });

    const grid = cellGridOf(20, 15, 50, gridType);
    const spot = (col: number, row: number) => {
      const { x, y } = cellCenterOf(grid, cellIndexOf(grid, col, row));
      return { x: x / 50, y: y / 50 };
    };
    const heightAt = (col: number, row: number) => {
      const { x, y } = spot(col, row);
      return groundSurfaceOf(sceneReliefChunks(state.current)).heightAt(x, y);
    };
    function draw(from: { x: number; y: number }, to: { x: number; y: number }, free = false): void {
      steps.down(from, free);
      for (const share of [0.3, 0.6, 1]) {
        steps.move({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share });
      }
      steps.up();
    }

    it('raises what is drawn over, a second tier on the first, each as one step of the history', () => {
      steps.rise.set(1.5);
      draw(spot(2, 2), spot(8, 7));
      draw(spot(3, 3), spot(5, 5));
      expect([heightAt(8, 7), heightAt(4, 4), heightAt(10, 4)]).toEqual([1.5, 3, 0]);
      state.undo();
      expect(heightAt(4, 4)).toBe(1.5);
      state.undo();
      expect(heightAt(4, 4)).toBe(0);
      state.redo();
      expect(heightAt(4, 4)).toBe(1.5);
    });

    it('makes no more than is drawn over in the end, however far the hand went on the way', () => {
      steps.down(spot(2, 2), false);
      steps.move(spot(12, 10));
      expect(heightAt(12, 10)).toBe(1);
      steps.move(spot(4, 4));
      steps.up();
      expect([heightAt(4, 4), heightAt(12, 10)]).toEqual([1, 0]);
    });

    it('goes on along the edge of the board where the hand draws out past it', () => {
      draw(spot(10, 10), { x: 40, y: 40 });
      expect([heightAt(10, 10), heightAt(19, 14), heightAt(9, 14)]).toEqual([1, 1, 0]);
    });

    it('digs, and lets go of what is dug and raised again', () => {
      steps.shape.set('pit');
      draw(spot(2, 2), spot(8, 7));
      expect(heightAt(5, 5)).toBe(-1);
      steps.shape.set('clear');
      draw(spot(2, 2), spot(5, 7));
      expect([heightAt(4, 5), heightAt(7, 5)]).toEqual([0, -1]);
    });

    it('raises along the way of the brush', () => {
      steps.way.set('brush');
      draw(spot(3, 6), spot(12, 6));
      expect([heightAt(3, 6), heightAt(8, 6), heightAt(12, 6), heightAt(8, 11)]).toEqual([1, 1, 1, 0]);
    });

    it.each(['stairs', 'ramp'] as const)('leads %s up from the ground to a terrace, told as it is drawn', (shape) => {
      steps.rise.set(2);
      draw(spot(9, 2), spot(14, 9));
      steps.shape.set(shape);
      steps.face.set('masonry');
      steps.down(spot(3, 5), false);
      steps.move(spot(11, 5));
      expect(steps.told()).toEqual({ shape, from: 0, to: 2 });
      steps.up();
      expect(steps.told()).toBeNull();
      const way = [4, 5, 6, 7, 8].map((col) => heightAt(col, 5));
      way.slice(1).forEach((height, at) => expect(height).toBeGreaterThanOrEqual(way[at]));
      expect(way[4]).toBeGreaterThan(1.2);
      expect(way[4]).toBeLessThanOrEqual(2);
      expect(heightAt(11, 5)).toBe(2);
    });

    it('takes back what is called off, and leaves no layer of heights shaped by it', () => {
      const [layers, active] = [state.current.layers.length, state.activeLayerId()];
      steps.down(spot(2, 2), false);
      steps.move(spot(8, 7));
      steps.callOff();
      expect(sceneReliefChunks(state.current)).toEqual([]);
      expect([state.current.layers.length, state.activeLayerId()]).toEqual([layers, active]);

      draw(spot(2, 2), spot(8, 7));
      steps.down(spot(3, 3), false);
      steps.move(spot(5, 5));
      steps.callOff();
      expect([heightAt(4, 4), state.current.layers.length]).toEqual([1, layers + 1]);
    });

    it('comes back from a file as it was made', () => {
      draw(spot(2, 2), spot(8, 7));
      const before = groundSurfaceOf(sceneReliefChunks(state.current));
      const read = deserializeScene(serializeScene(state.current))!;
      const after = groundSurfaceOf(sceneReliefChunks(read));
      const { x, y } = spot(5, 5);
      expect(after.treads!.at(Math.floor(x * 4), Math.floor(y * 4))).toEqual(
        before.treads!.at(Math.floor(x * 4), Math.floor(y * 4))
      );
    });
  }
);
