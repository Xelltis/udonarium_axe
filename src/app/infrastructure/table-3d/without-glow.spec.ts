import { withoutGlow } from '@axe/infrastructure/table-3d/without-glow';
import { mrt, output, vec4 } from 'three/tsl';
import type { MRTNode, Node, NodeBuilder } from 'three/webgpu';

/** What is written into each of the pictures a scene is drawn into, by what those go by. */
function writtenInto(written: MRTNode, names: readonly string[]): readonly (Node | undefined)[] {
  const builder = {
    renderer: { getRenderTarget: () => ({ textures: names.map((name) => ({ name })) }) },
    getOutputType: () => 'vec4',
    getNodeProperties: () => ({}),
  };
  written.setup(builder as unknown as NodeBuilder);
  return (written as unknown as { members: readonly (Node | undefined)[] }).members;
}

/** The numbers a colour is made of, as far as they are written as such. */
function numbersOf(node: Node | undefined): unknown[] {
  const inner = (node as unknown as { node?: { nodes?: { value?: unknown }[] } })?.node;
  const { nodes } = (inner?.nodes ? inner : node) as unknown as { nodes: { value?: unknown }[] };
  return nodes.slice(0, 3).map(({ value }) => value);
}

describe('a material that gives off no glow', () => {
  it('writes its colour where the scene is drawn straight onto the canvas', () => {
    const [colour, ...others] = writtenInto(withoutGlow(), ['']);
    expect(colour).toBeDefined();
    expect(others).toEqual([]);
  });

  it('writes its colour and no glow through the finishing', () => {
    const finishing = mrt({ output, glow: vec4(1, 1, 1, 1) });
    const [colour, glow, ...others] = writtenInto(finishing.merge(withoutGlow()), ['output', 'glow']);
    expect(colour).toBeDefined();
    expect(numbersOf(glow)).toEqual([0, 0, 0]);
    expect(others).toEqual([]);
  });
});
