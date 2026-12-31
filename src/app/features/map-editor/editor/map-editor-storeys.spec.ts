import { TestBed } from '@angular/core/testing';
import type { CellLayer } from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorSteps } from '@axe/features/map-editor/editor/map-editor-steps';
import { MapEditorStoreys } from '@axe/features/map-editor/editor/map-editor-storeys';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const { placement: _placement, altitude: _altitude, storey: _storey, ...plain } = DEFAULT_FUNCTION_SPEC.terrain;

function wall(id: string, col: number, row: number, width: number, depth: number): SceneThing {
  const look = { ...plain, name: id, height: 2, blocksClimb: true };
  return { id, x: col + width / 2, y: row + depth / 2, width, depth, turn: 0, lift: 0, look };
}

const house = () => [wall('n', 2, 2, 7, 1), wall('s', 2, 7, 7, 1), wall('w', 2, 3, 1, 4), wall('e', 8, 3, 1, 4)];

describe('the storeys of the map in hand', () => {
  let state: MapEditorState;
  let storeys: MapEditorStoreys;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, MapEditorState, MapEditorStoreys, MapEditorSteps],
    });
    state = TestBed.inject(MapEditorState);
    storeys = TestBed.inject(MapEditorStoreys);
    state.newScene(16, 12, 50, 'transparent');
  });

  function built(): void {
    state.applyCommitted(() => (state.current.things = house()));
  }

  it('is a map of one until another is laid, which is then the one worked on', () => {
    expect([storeys.count(), state.storey(), state.current === state.whole]).toEqual([1, 1, true]);

    storeys.add(false);

    expect([storeys.count(), state.storey(), storeys.rise()]).toEqual([2, 2, 2.5]);
    expect(state.current).toBe(state.whole.upper![0]);
    state.applyCommitted(() => (state.current.things = [wall('chest', 4, 4, 1, 1)]));
    expect(state.whole.things ?? []).toEqual([]);
  });

  it('lays no more storeys than a map is read back with', () => {
    while (storeys.mayAdd()) storeys.add(false);
    const { length } = state.whole.upper!;
    storeys.add(false);
    expect(state.whole.upper).toHaveLength(length);
    expect(state.storey()).toBe(length + 1);
  });

  it('begins one with the walls under it and a floor within them, laid as the room under it is', () => {
    expect(storeys.canCopy()).toBe(false);
    built();
    expect(storeys.canCopy()).toBe(true);

    storeys.add(true);

    const [floor] = state.current.layers as CellLayer[];
    expect(Object.keys(floor.cells)).toHaveLength(7 * 6);
    expect(state.current.things).toHaveLength(4);
    expect(new Set(state.current.things!.map(({ id }) => id))).not.toContain('n');
    expect(storeys.rise()).toBe(2);
  });

  it('goes back and forth over laying one, taking it off and raising it as over any other step', () => {
    built();
    storeys.add(true);
    state.setStoreyRise(3);
    expect(storeys.rise()).toBe(3);

    state.removeStorey();
    expect([storeys.count(), state.storey()]).toEqual([1, 1]);
    state.undo();
    state.toStorey(2);
    expect([storeys.count(), storeys.rise()]).toEqual([2, 3]);
    state.undo();
    expect(storeys.rise()).toBe(2);
    state.undo();
    // The storey that was worked on is gone with the step taken back.
    expect([storeys.count(), state.storey()]).toEqual([1, 1]);
    state.removeStorey();
    expect(storeys.count()).toBe(1);
  });

  it('lets go of what shapes the ground, and paints only what goes off underfoot, over a storey', () => {
    storeys.add(false);
    state.toStorey(1);
    state.tool.set('relief');
    state.functionRole.set('moveCost');

    state.toStorey(2);

    expect([state.mayUse('relief'), state.mayUse('steps'), state.tool()]).toEqual([false, true, 'select']);
    expect(state.functionRole()).toBe('trigger');
    state.toStorey(9);
    expect(state.storey()).toBe(2);
  });

  it('keeps every storey on the same cells as the map', () => {
    storeys.add(false);
    state.resize(20, 14);

    expect(state.whole).toMatchObject({ cols: 20, rows: 14 });
    expect(state.current).toMatchObject({ cols: 20, rows: 14 });
  });

  it('builds a stair on a storey of steps set down together, up to the one over it', () => {
    built();
    storeys.add(true);
    storeys.add(true);
    state.toStorey(2);
    const steps = TestBed.inject(MapEditorSteps);
    state.tool.set('steps');
    expect(steps.shapes()).toEqual(['stairs', 'bridge']);
    expect(steps.next()).toBe(3);

    steps.down({ x: 7.5, y: 4.5 }, false);
    steps.move({ x: 4.5, y: 4.5 });
    steps.up();

    const built_ = state.current.things!.filter(({ step }) => step);
    expect(built_.length).toBeGreaterThan(4);
    expect(new Set(built_.map(({ group }) => group)).size).toBe(1);
    expect(Math.max(...built_.map(({ look }) => look.height))).toBeGreaterThan(1.5);
    const [, , third] = storeys.laid();
    expect(third.floor.has(4 * 16 + 5)).toBe(false);
    expect(third.floor.has(6 * 16 + 5)).toBe(true);

    state.undo();
    expect(state.current.things!.some(({ step }) => step)).toBe(false);
  });
});
