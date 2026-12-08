import { SceneVeil } from '@axe/infrastructure/table-3d/veil';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';

/** Every node a material's output is worked out from. */
function nodesOf(material: MeshBasicNodeMaterial): Set<Node> {
  const found = new Set<Node>();
  material.outputNode?.traverse((node: Node) => found.add(node));
  return found;
}

describe('SceneVeil', () => {
  it('darkens what is drawn unlit on a dark table, and lays the veil alone over light given off', () => {
    const veil = new SceneVeil(0);
    const darkness = (veil as unknown as { darkness: Node }).darkness;
    const [unlit, glow] = [new MeshBasicNodeMaterial(), new MeshBasicNodeMaterial()];

    veil.cover(unlit, 'unlit', false);
    veil.cover(glow, 'glow', false);

    expect(nodesOf(unlit).has(darkness)).toBe(true);
    expect(nodesOf(glow).has(darkness)).toBe(false);
    expect(glow.outputNode).not.toBeNull();
  });
});
