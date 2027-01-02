import { TestBed } from '@angular/core/testing';
import type { FunctionLayer } from '@axe/domain/map-editor/scene';
import { cellCenterOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { MapEditorLooks } from '@axe/features/map-editor/editor/map-editor-looks';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'MapEditorLooks on a grid of kind %s',
  (gridType) => {
    let state: MapEditorState;
    let looks: MapEditorLooks;

    beforeEach(() => {
      TestBed.configureTestingModule({ providers: [MapEditorState, MapEditorLooks] });
      state = TestBed.inject(MapEditorState);
      looks = TestBed.inject(MapEditorLooks);
      state.newScene(20, 15, 50, 'transparent');
      state.setGridType(gridType);
      state.functionRole.set('ambience');
      state.tool.set('look');
    });

    const spot = (col: number, row: number) => {
      const { x, y } = cellCenterOf(looks.grid(), cellIndexOf(looks.grid(), col, row));
      return { x: x / 50, y: y / 50 };
    };
    function drag(from: [number, number], to: [number, number] = from, alt = false): void {
      looks.down(spot(...from), alt);
      if (to !== from) looks.move(spot(...to));
      looks.up();
    }
    const laid = () =>
      state.current.layers
        .filter((layer): layer is FunctionLayer => layer.kind === 'function')
        .map(({ spec, cells }) => [spec.ambience.kind, Object.keys(cells).length]);

    it('lays a circle over the rectangle drawn, one beside another a circle of its own, each as one step', () => {
      looks.take('circle');
      expect(looks.way()).toBe('box');
      drag([2, 2], [4, 4]);
      drag([5, 2], [7, 4]);
      drag([12, 10], [14, 12]);
      expect(laid()).toEqual([
        ['circle', 18],
        ['circle', 9],
      ]);
      state.undo();
      expect(laid()).toEqual([
        ['circle', 9],
        ['circle', 9],
      ]);
    });

    it('paints water along the way of the hand, and one ground in place of another, but fog over either', () => {
      looks.take('water', 'mud');
      expect(looks.way()).toBe('brush');
      expect(looks.look()).toMatchObject({ kind: 'water', turbidity: 1 });
      drag([3, 5], [9, 5]);
      const [[, wet]] = laid() as [[string, number]];
      expect(wet).toBeGreaterThanOrEqual(7);

      looks.take('lava');
      drag([3, 5], [9, 5]);
      expect(laid()).toEqual([['lava', wet]]);
      looks.take('fog');
      drag([2, 4], [10, 6]);
      expect(laid().map(([kind]) => kind)).toEqual(['lava', 'fog']);
    });

    it('clears what is under the brush, with Alt whatever the way, and leaves no empty layer behind', () => {
      looks.take('grass');
      drag([3, 5], [6, 5]);
      drag([3, 5], [6, 5], true);
      expect(laid()).toEqual([]);
      state.undo();
      expect(laid().map(([kind]) => kind)).toEqual(['grass']);
      looks.way.set('clear');
      drag([3, 5], [6, 5]);
      expect(laid()).toEqual([]);
    });

    it('takes up a look pressed for it to be changed, and changes none by taking up another to lay', () => {
      looks.take('circle');
      drag([2, 2], [4, 4]);
      looks.take('barrier');
      expect(laid()).toEqual([['circle', 9]]);
      drag([10, 10]);
      expect(looks.picked()).toBeNull();

      drag([3, 3]);
      expect(looks.kind()).toBe('circle');
      expect(looks.picked()?.size).toBe(9);
      looks.change({ color: '#ff0000', density: 1 });
      const [layer] = state.current.layers as FunctionLayer[];
      expect(layer.spec.ambience).toMatchObject({ kind: 'circle', color: '#ff0000', density: 1 });
      expect(looks.shown()).toMatchObject([{ kind: 'circle', color: '#ff0000', box: { width: 3, height: 3 } }]);
    });

    it('lays nothing where the rectangle is called off', () => {
      looks.take('holy');
      looks.down(spot(2, 2), false);
      looks.move(spot(5, 5));
      expect(looks.draft()).toMatchObject({ width: 4, height: 4 });
      looks.callOff();
      looks.up();
      expect(looks.draft()).toBeNull();
      expect(laid()).toEqual([]);
    });
  }
);
