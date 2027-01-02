import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { thingAlong } from '@axe/domain/map-editor/thing-ray';
import type { TableRay } from '@axe/domain/tabletop/camera/table-camera';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';

const PX = 50;

function thing(id: string, x: number, y: number, over: Partial<SceneThing> = {}): SceneThing {
  return { ...bundledThing(placeableModelOf('tree_oak')!, id), id, x, y, width: 1, depth: 1, ...over };
}

/** A line of sight coming down on a point of the floor from the south, aslant, as a tipped map is seen. */
function towards(x: number, y: number): TableRay {
  const direction = { x: 0, y: -Math.SQRT1_2, z: -Math.SQRT1_2 };
  return { origin: { x: x * PX, y: y * PX + 1000, z: 1000 }, direction, from: 0 };
}

describe('thingAlong()', () => {
  it('takes hold of a tree by its crown, though the floor under the hand lies well behind it', () => {
    const tree = thing('tree', 5.5, 8.5);

    expect(tree.look.height).toBeGreaterThan(3);
    expect(thingAlong([tree], towards(5.5, 6), PX)?.thing.id).toBe('tree');
    expect(thingAlong([tree], towards(5.5, 3), PX)).toBeNull();
    expect(thingAlong([tree], towards(8, 8), PX)).toBeNull();
  });

  it('takes the nearer of two in a line, whichever was set down first', () => {
    const near = thing('near', 5.5, 8.5);
    const far = thing('far', 5.5, 6.5);

    expect(thingAlong([near, far], towards(5.5, 6), PX)?.thing.id).toBe('near');
    expect(thingAlong([far, near], towards(5.5, 6), PX)?.thing.id).toBe('near');
  });

  it('goes past the empty rest of a cell to what stands behind it, for a thing that fills but a part of it', () => {
    const wall = thing('wall', 5.5, 7.5);
    const crate = thing('crate', 5.5, 5.5);
    const bodies = new Map([['wall', [{ x: 5.5, y: 7.5, width: 0.1, depth: 1, turn: 0 }]]]);
    const beside = towards(5.9, 5.2);

    expect(thingAlong([wall, crate], beside, PX)?.thing.id).toBe('wall');
    expect(thingAlong([wall, crate], beside, PX, () => 0, Infinity, bodies)?.thing.id).toBe('crate');
  });

  it('meets a thing as it is turned, raised, and standing on raised ground', () => {
    const plank = thing('plank', 5, 5, { width: 6, depth: 0.4, look: { ...thing('', 0, 0).look, height: 0 } });
    const down = (x: number, y: number): TableRay => ({
      origin: { x: x * PX, y: y * PX, z: 500 },
      direction: { x: 0, y: 0, z: -1 },
    });

    expect(thingAlong([plank], down(7.5, 5), PX)?.thing.id).toBe('plank');
    expect(thingAlong([{ ...plank, turn: 90 }], down(7.5, 5), PX)).toBeNull();
    expect(thingAlong([{ ...plank, turn: 90 }], down(5, 7.5), PX)?.thing.id).toBe('plank');
    expect(thingAlong([{ ...plank, lift: 2 }], towards(5, 3), PX)?.thing.id).toBe('plank');
    expect(thingAlong([plank], towards(5, 3), PX)).toBeNull();
    expect(thingAlong([plank], towards(5, 3), PX, () => 2 * PX)?.thing.id).toBe('plank');
  });
});
