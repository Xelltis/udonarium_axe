import { paintedAsThings } from '@axe/domain/map-editor/painted-things';
import { createLayer, createScene, type FunctionLayer, type MapScene } from '@axe/domain/map-editor/scene';
import { planFunctionPaint } from '@axe/domain/map-editor/table-apply';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { blankTableSnapshot } from '@axe/domain/tabletop/table-snapshot';

function layer(role: FunctionLayer['role'], cells: string[], spec = DEFAULT_FUNCTION_SPEC): FunctionLayer {
  const made = createLayer('function', role) as FunctionLayer;
  return { ...made, role, spec, cells: Object.fromEntries(cells.map((key) => [key, true as const])) };
}

const scene = (...layers: MapScene['layers']): MapScene => ({ ...createScene(10, 8, 50), layers });

describe('paintedAsThings()', () => {
  it('makes a thing of each block a painted wall was laid as, and leaves what is painted on the ground', () => {
    const wall = layer('terrain', ['1,1', '2,1', '3,1', '1,2']);
    const trap = layer('trigger', ['5,5']);
    const read = paintedAsThings(scene(wall, trap));

    expect(read.layers).toEqual([trap]);
    const cells = read.things!.reduce((sum, { width, depth }) => sum + width * depth, 0);
    expect(cells).toBe(4);
    expect(new Set(read.things!.map(({ id }) => id)).size).toBe(read.things!.length);
  });

  it('lays on the table just what the painting would have', () => {
    const spec = {
      ...DEFAULT_FUNCTION_SPEC,
      object: { ...DEFAULT_FUNCTION_SPEC.object, model: 'tree_oak', density: 1 },
    };
    const painted = scene(layer('terrain', ['1,1', '2,1']), layer('object', ['4,4', '6,5'], spec));
    const before = planFunctionPaint(painted, blankTableSnapshot(painted))!.terrain.add;
    const after = planFunctionPaint(paintedAsThings(painted), blankTableSnapshot(painted))!.things!.add;

    const told = (blocks: readonly { col: number; row: number; width: number; height: number }[]) =>
      blocks.map(({ col, row, width, height }) => [col, row, width, height].join()).sort();
    expect(before.length).toBeGreaterThan(2);
    expect(told(after.map(({ block }) => block))).toEqual(told(before));
  });

  it('answers a map with nothing standing painted on it as it is', () => {
    const plain = scene(layer('mask', ['1,1']));
    expect(paintedAsThings(plain)).toBe(plain);
  });
});
