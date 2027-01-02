import { floorChangedIn, floorSeen } from '@axe/domain/map-editor/floor-changes';
import {
  type CellLayer,
  createLayer,
  createScene,
  type FillStyle,
  type SoftStroke,
} from '@axe/domain/map-editor/scene';
import { GridType } from '@axe/domain/tabletop/game-table';

const RED: FillStyle = { type: 'solid', color: '#f00' };
const stroke = (points: number[], id = 's'): SoftStroke => ({ id, fill: RED, radius: 1, rough: 0, points });

describe('floorChangedIn()', () => {
  function painted(gridType = GridType.SQUARE) {
    const scene = createScene(20, 15, 50, gridType);
    const layer = createLayer('cell', 'floor') as CellLayer;
    layer.cells['1,1'] = RED;
    scene.layers = [layer];
    return { scene, layer, before: floorSeen(scene) };
  }

  it('finds no change where there is none, though the layers are painted in place', () => {
    const { scene, layer, before } = painted();
    layer.cells = { ...layer.cells };
    expect(floorChangedIn(before, floorSeen(scene), scene)).toBeNull();
  });

  it.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
    'takes in the cells painted, painted over and wiped, and little more, on a grid of kind %s',
    (gridType) => {
      const { scene, layer, before } = painted(gridType);
      layer.cells['6,5'] = RED;
      const added = floorChangedIn(before, floorSeen(scene), scene);
      expect(added).toMatchObject({ left: expect.any(Number) });
      const { left, top, right, bottom } = added as Exclude<typeof added, 'whole' | null>;
      expect(right - left).toBe(2);
      expect(bottom - top).toBe(2);
      expect(left).toBeGreaterThan(4);

      delete layer.cells['1,1'];
      const wiped = floorChangedIn(before, floorSeen(scene), scene) as Exclude<typeof added, 'whole' | null>;
      expect(wiped.left).toBeLessThan(2);
      expect(wiped.right).toBe(right);
    }
  );

  it('takes in the end alone of a stroke that goes on, and all of one put back or painted afresh', () => {
    const { scene, layer } = painted();
    const points = [2, 2, 4, 2, 10, 2];
    layer.strokes = [stroke(points)];
    const before = floorSeen(scene);
    // The hand goes on in the same list of points.
    points.push(12, 2);
    layer.strokes = [{ ...layer.strokes[0], points }];
    const on = floorChangedIn(before, floorSeen(scene), scene) as { left: number; right: number };
    expect(on.left).toBeGreaterThan(2);
    expect(on.right).toBeGreaterThan(13);

    layer.strokes = [];
    const back = floorChangedIn(before, floorSeen(scene), scene) as { left: number };
    expect(back.left).toBeLessThan(1);
  });

  it('has all of it painted anew where a layer is hidden, or the map laid out otherwise', () => {
    const { scene, layer, before } = painted();
    layer.visible = false;
    expect(floorChangedIn(before, floorSeen(scene), scene)).toBe('whole');
    layer.visible = true;
    scene.cols = 21;
    expect(floorChangedIn(before, floorSeen(scene), scene)).toBe('whole');
  });
});
