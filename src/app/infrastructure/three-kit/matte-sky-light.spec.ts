import { MatteSkyLight } from '@axe/infrastructure/three-kit/matte-sky-light';
import { HemisphereLight, type NodeBuilder } from 'three/webgpu';

/** The node the library lights the scene by a light through, as it makes one for it. */
interface LightNode {
  setup(builder: NodeBuilder): unknown;
}

function nodeOf(light: HemisphereLight): LightNode {
  const make = (light as unknown as { _lightNode: new (light: HemisphereLight) => LightNode })._lightNode;
  return new make(light);
}

/** What a light adds to the scene: how often it lights a face, and how often it is thrown back by one. */
function addedBy(light: HemisphereLight): { falls: number; mirrored: number } {
  const addAssign = vi.fn();
  const indirectRadiance = vi.fn();
  const context = { irradiance: { addAssign }, lightingModel: { indirectRadiance } };
  nodeOf(light).setup({ context } as unknown as NodeBuilder);
  return { falls: addAssign.mock.calls.length, mirrored: indirectRadiance.mock.calls.length };
}

describe('MatteSkyLight', () => {
  it('falls on a face and is mirrored in none, where the sky of the library is mirrored as well', () => {
    expect(addedBy(new MatteSkyLight(0xffffff, 0x202020, 1))).toEqual({ falls: 1, mirrored: 0 });
    expect(addedBy(new HemisphereLight(0xffffff, 0x202020, 1))).toEqual({ falls: 1, mirrored: 1 });
  });

  it('is a sky in every other way, its colours and its strength set as those of one', () => {
    const light = new MatteSkyLight(0x336699, 0x112233, 0.5);

    expect(light.isHemisphereLight).toBe(true);
    expect([light.color.getHex(), light.groundColor.getHex(), light.intensity]).toEqual([0x336699, 0x112233, 0.5]);
  });
});
