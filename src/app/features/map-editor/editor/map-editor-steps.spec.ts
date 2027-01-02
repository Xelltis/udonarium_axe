import { TestBed } from '@angular/core/testing';
import { levelledTo, treadsAlong } from '@axe/domain/map-editor/ground-shapes';
import { sceneReliefChunks } from '@axe/domain/map-editor/relief';
import { deserializeScene, serializeScene } from '@axe/domain/map-editor/serialize';
import { cellCenterOf, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { FLAT_GROUND, groundLiftOfBlock, groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorSteps } from '@axe/features/map-editor/editor/map-editor-steps';
import { MapEditorStoreys } from '@axe/features/map-editor/editor/map-editor-storeys';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'MapEditorSteps on a grid of kind %s',
  (gridType) => {
    let state: MapEditorState;
    let steps: MapEditorSteps;

    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [...TEST_PROVIDERS, MapEditorState, MapEditorStoreys, MapEditorSteps],
      });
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

    it('makes a stair anew only as the hand comes to where it is another, and is let go of just as well', () => {
      steps.shape.set('stairs');
      const from = spot(3, 6);
      steps.down(from, false);
      let made = 0;
      let [before, moves] = [state.sceneTick(), 0];
      for (let far = 1; far <= 6; far += 0.06, moves++) {
        steps.move({ x: from.x + far, y: from.y });
        if (state.sceneTick() !== before) made++;
        before = state.sceneTick();
      }
      expect(made).toBeGreaterThan(3);
      expect(made).toBeLessThan(moves / 2);
      steps.up();
      expect(heightAt(6, 6)).toBeGreaterThan(0);
      state.undo();
      expect(heightAt(6, 6)).toBe(0);
    });

    it('raises along the way of the brush', () => {
      steps.way.set('brush');
      draw(spot(3, 6), spot(12, 6));
      expect([heightAt(3, 6), heightAt(8, 6), heightAt(12, 6), heightAt(8, 11)]).toEqual([1, 1, 1, 0]);
    });

    it('raises all the brush went over, wound about as its way is and in however many moves', () => {
      steps.way.set('brush');
      const way = Array.from({ length: 40 }, (_, at) => ({ x: 3 + at * 0.3, y: 6 + Math.sin(at / 4) * 2 }));
      steps.down(way[0], false);
      for (const at of way.slice(1)) steps.move(at);
      steps.up();
      const ground = groundSurfaceOf(sceneReliefChunks(state.current));
      expect(way.map(({ x, y }) => ground.heightAt(x, y))).toEqual(way.map(() => 1));
      if (gridType !== GridType.SQUARE) return;
      const places = treadsAlong(way, steps.brush(), grid);
      const all = groundSurfaceOf(levelledTo([], FLAT_GROUND, places, { height: 1, face: 'rock', digs: false }));
      for (let x = 0.125; x < 20; x += 0.25) {
        for (let y = 0.125; y < 15; y += 0.25) expect(ground.heightAt(x, y)).toBe(all.heightAt(x, y));
      }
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

    describe('laying a bridge', () => {
      const spans = () => state.current.things ?? [];
      const topOf = () => {
        const [{ x, y, width, depth, turn, lift, look }] = spans();
        const ground = groundSurfaceOf(sceneReliefChunks(state.current));
        const location = { x: (x - width / 2) * 50, y: (y - depth / 2) * 50 };
        return lift + look.height + groundLiftOfBlock(ground, 50, { location, width, depth, rotate: turn }) / 50;
      };
      beforeEach(() => {
        steps.rise.set(2);
        draw(spot(1, 1), spot(5, 12));
        draw(spot(11, 1), spot(16, 12));
        steps.shape.set('bridge');
      });

      it('joins two cliffs level with them, one bridge from the press to the end of it, as one step', () => {
        const layers = state.current.layers.length;
        draw(spot(4, 6), spot(13, 6));
        expect(spans()).toHaveLength(1);
        expect(spans()[0]).toMatchObject({ depth: 2, look: { model: 'span_rock' } });
        expect(spans()[0].width).toBeLessThan(6);
        expect(topOf()).toBeCloseTo(2);
        expect(state.current.layers.length).toBe(layers);
        state.undo();
        expect(spans()).toEqual([]);
        state.redo();
        expect(spans()).toHaveLength(1);
      });

      it('leaves it where it is as the ground is dug under it, and goes with what is let go of there', () => {
        draw(spot(4, 6), spot(13, 6));
        steps.shape.set('pit');
        draw(spot(7, 2), spot(9, 11));
        expect(topOf()).toBeCloseTo(2);
        steps.shape.set('clear');
        draw(spot(1, 1), spot(3, 3));
        expect(spans()).toHaveLength(1);
        draw(spot(6, 3), spot(10, 9));
        expect(spans()).toEqual([]);
        state.undo();
        expect(topOf()).toBeCloseTo(2);
      });

      it('takes back one that is called off', () => {
        steps.down(spot(4, 6), false);
        steps.move(spot(13, 6));
        expect(steps.told()).toEqual({ shape: 'bridge', from: 0, to: 2 });
        steps.callOff();
        expect(state.current.things).toBeUndefined();
      });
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
