import { THROWN_STYLES } from '@axe/domain/effect/effect-kind';
import type { EffectThing, EffectThingShape } from '@axe/domain/effect/scene/effect-scene';
import { ThingLayer } from '@axe/infrastructure/table-3d/things/thing-layer';
import { boardShape } from '@axe/infrastructure/table-3d/things/thing-pictures';
import { type BuiltShape, thingShape } from '@axe/infrastructure/table-3d/things/thing-shapes';
import { uniform } from 'three/tsl';
import { type InstancedBufferGeometry, type Mesh, Texture, TextureLoader } from 'three/webgpu';

const BUILT = [
  ...THROWN_STYLES.filter((style) => style !== 'net' && style !== 'picture'),
  'link',
  'weight',
  'missile',
  'cruise',
  'rocket',
] as BuiltShape[];

function thing(shape: EffectThingShape, more: Partial<EffectThing> = {}): EffectThing {
  return {
    shape,
    x: 10,
    y: 20,
    z: 30,
    size: 50,
    way: { x: 1, y: 0, z: 0 },
    face: { x: 0, y: 0, z: 1 },
    color: '#ff0000',
    alpha: 1,
    ...more,
  };
}

describe('the shapes of the things effects throw', () => {
  it('are about as long as one from end to end, and turned about their middle', () => {
    for (const name of BUILT) {
      const shape = thingShape(name);
      shape.computeBoundingBox();
      const { min, max } = shape.boundingBox!;
      const longest = Math.max(max.x - min.x, max.y - min.y);
      expect(longest, name).toBeGreaterThan(0.75);
      expect(longest, name).toBeLessThan(1.35);
      for (const axis of ['x', 'y', 'z'] as const) expect(Math.abs(max[axis] + min[axis]) / 2, name).toBeLessThan(0.35);
    }
  });

  it('have every face looking out to one side, none of them fallen in on itself or left without a way to look', () => {
    for (const name of BUILT) {
      const shape = thingShape(name);
      const points = shape.getAttribute('position').array;
      expect([...points].every(Number.isFinite), name).toBe(true);
      const looks = shape.getAttribute('normal').array;
      for (let at = 0; at < looks.length; at += 3) {
        expect(Math.hypot(looks[at], looks[at + 1], looks[at + 2]), name).toBeCloseTo(1, 2);
      }
    }
  });

  it('are a board as long as one along the way its tip points, for a picture', () => {
    for (const [turn, broad] of [
      [0, 0.5],
      [Math.PI / 2, 2],
      [Math.PI / 4, 1],
    ]) {
      const shape = boardShape(turn, broad);
      shape.computeBoundingBox();
      const { min, max } = shape.boundingBox!;
      expect(max.x - min.x).toBeCloseTo(1, 4);
    }
  });
});

describe('the things effects throw, drawn in the scene', () => {
  let layer: ThingLayer;
  let redrawn: ReturnType<typeof vi.fn<() => void>>;
  let loads: { url: string; came: (texture: Texture) => void; failed: () => void }[];

  beforeEach(() => {
    loads = [];
    vi.spyOn(TextureLoader.prototype, 'load').mockImplementation(((
      url: string,
      came: (texture: Texture) => void,
      _progress: unknown,
      failed: () => void
    ) => {
      const texture = new Texture();
      loads.push({
        url,
        failed,
        came: () => {
          texture.image = { width: 40, height: 80 };
          came(texture);
        },
      });
      return texture;
    }) as never);
    redrawn = vi.fn();
    layer = new ThingLayer(uniform(0), redrawn);
  });

  afterEach(() => {
    layer.dispose();
    vi.restoreAllMocks();
  });

  it('draws nothing until something is thrown, and nothing once it is gone', () => {
    expect(layer.shown).toBe(0);
    layer.set([thing('axe'), thing('axe', { ghost: true }), thing('knife')]);
    expect(layer.shown).toBe(3);
    layer.set([]);
    expect(layer.shown).toBe(0);
  });

  it('puts each where it is, with the height of the table up', () => {
    layer.set([thing('axe')]);
    const mesh = layer.group.children.find(
      (one) => ((one as Mesh).geometry as InstancedBufferGeometry).instanceCount === 1
    ) as Mesh;
    expect([...mesh.geometry.getAttribute('at').array].slice(0, 4)).toEqual([10, 30, 20, 50]);
  });

  it('makes room for more of one shape than it first had', () => {
    layer.set(Array.from({ length: 100 }, () => thing('link')));
    expect(layer.shown).toBe(100);
  });

  it('draws a picture once it has come, fetched once, and has the scene drawn again for it', () => {
    const picture = { url: 'blob:mine', turn: 0 };
    layer.set([thing('picture', { picture }), thing('picture', { picture, ghost: true })]);
    expect(layer.shown).toBe(0);
    expect(loads.map((load) => load.url)).toEqual(['blob:mine']);

    loads[0].came(new Texture());
    expect(redrawn).toHaveBeenCalled();
    expect(layer.shown).toBe(2);
    layer.set([thing('picture', { picture })]);
    expect(loads).toHaveLength(1);
  });

  it('throws a card in place of a picture that cannot be had', () => {
    layer.set([thing('picture', { picture: { url: 'blob:gone', turn: 0 } })]);
    loads[0].failed();
    expect(layer.shown).toBe(1);
  });

  it('keeps only so many pictures ready', () => {
    for (let nth = 0; nth < 20; nth++) {
      layer.set([thing('picture', { picture: { url: `blob:${nth}`, turn: 0 } })]);
      loads.at(-1)!.came(new Texture());
    }
    layer.set([]);
    const before = layer.group.children.length;
    layer.set([thing('picture', { picture: { url: 'blob:0', turn: 0 } })]);
    expect(loads.at(-1)!.url).toBe('blob:0');
    expect(layer.group.children.length).toBeLessThanOrEqual(before);
  });
});
