import { type DarknessTaking, SceneVeil } from '@axe/infrastructure/table-3d/veil';
import { normalWorld } from 'three/tsl';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu';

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

  it('lays the glow round a lamp on what is lit by how far it faces up, and whole on a picture', () => {
    const veil = new SceneVeil(0);
    const { glowing } = veil as unknown as { glowing: Node };
    const [lit, lamps, picture] = [
      new MeshStandardNodeMaterial(),
      new MeshStandardNodeMaterial(),
      new MeshBasicNodeMaterial(),
    ];

    veil.cover(lit, 'lit', false);
    veil.cover(lamps, 'lamps', false);
    veil.cover(picture, 'unlit', false);

    const drawn = [lit, lamps, picture].map((material) => nodesOf(material as MeshBasicNodeMaterial));
    expect(drawn.map((nodes) => nodes.has(glowing))).toEqual([true, true, true]);
    expect(drawn.map((nodes) => nodes.has(normalWorld as unknown as Node))).toEqual([true, true, false]);
  });

  it('lifts what the lamps light to as light as the board is drawn, but what they alone light', () => {
    const veil = new SceneVeil(0);
    const { lifted } = veil as unknown as { lifted: Node };
    const liftsOf = (material: MeshStandardNodeMaterial) => {
      const found = new Set<Node>();
      material.emissiveNode?.traverse((node: Node) => found.add(node));
      return found.has(lifted);
    };
    const [lit, lamps] = [new MeshStandardNodeMaterial(), new MeshStandardNodeMaterial()];

    veil.cover(lit, 'lit', false);
    veil.cover(lamps, 'lamps', false);

    expect([liftsOf(lit), liftsOf(lamps)]).toEqual([true, false]);
    expect(lamps.outputNode).not.toBeNull();
  });

  it('lights the side turned from a lamp of what the players tell apart, and of nothing else', () => {
    const veil = new SceneVeil(1);
    const { turnedLit } = veil as unknown as { turnedLit: Node };
    const takesOf = (taking: 'lit' | 'lamps', moonlit: boolean) => {
      const material = new MeshStandardNodeMaterial();
      veil.cover(material, taking, moonlit);
      const found = new Set<Node>();
      material.emissiveNode?.traverse((node: Node) => found.add(node));
      return found.has(turnedLit);
    };

    expect([takesOf('lit', false), takesOf('lamps', false)]).toEqual([true, true]);
    expect([takesOf('lit', true), takesOf('lamps', true)]).toEqual([false, false]);
  });

  it('lights the source of a glow as anything else, and lays none of the glow of the lamps over it', () => {
    const veil = new SceneVeil(1);
    const [lit, source] = [new MeshStandardNodeMaterial(), new MeshStandardNodeMaterial()];

    veil.cover(lit, 'lit', false);
    veil.cover(source, 'source', false);

    expect(source.emissiveNode).toBe(lit.emissiveNode);
    expect(source.outputNode).not.toBe(lit.outputNode);
    expect(lit.mrtNode).toBeNull();
    expect(source.mrtNode).not.toBeNull();
  });

  it('lays the very same nodes over materials taken in alike, so one shader draws them all', () => {
    const veil = new SceneVeil(1);
    const laid = (taking: DarknessTaking, moonlit: boolean, mirrors: boolean, emissive: number) => {
      const material = new MeshStandardNodeMaterial({ emissive });
      veil.cover(material, taking, moonlit, mirrors);
      return { output: material.outputNode, lift: material.emissiveNode };
    };
    const takings: DarknessTaking[] = ['lit', 'source', 'lamps', 'unlit', 'undimmed', 'glow'];
    for (const taking of takings) {
      for (const moonlit of [true, false]) {
        const [one, other] = [laid(taking, moonlit, true, 0), laid(taking, moonlit, true, 0)];
        expect(one.output, `${taking} ${moonlit}`).not.toBeNull();
        expect(one.output).toBe(other.output);
        expect(one.lift).toBe(other.lift);
      }
    }

    const plain = laid('lit', false, false, 0);
    expect(laid('lit', false, false, 0xff0000).lift).not.toBe(plain.lift);
    expect(laid('lit', false, true, 0).lift).not.toBe(plain.lift);
    expect(laid('lit', true, false, 0).lift).not.toBe(plain.lift);
    expect(laid('lamps', false, false, 0).lift).not.toBe(plain.lift);
    expect(new Set(takings.map((taking) => laid(taking, true, false, 0).output)).size).toBe(4);
  });
});
