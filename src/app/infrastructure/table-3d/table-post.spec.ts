import { readFileSync } from 'node:fs';

import { FACING_UP } from '@axe/infrastructure/table-3d/lying-faces';
import { TABLE_3D_QUALITY } from '@axe/infrastructure/table-3d/table-3d-quality';
import { TablePost } from '@axe/infrastructure/table-3d/table-post';
import BloomNode from 'three/addons/tsl/display/BloomNode.js';
import GTAONode from 'three/addons/tsl/display/GTAONode.js';
import { uniform, vec3 } from 'three/tsl';
import {
  type Node,
  NodeFrame,
  NormalBlending,
  Object3D,
  type PassNode,
  PerspectiveCamera,
  Scene,
  type WebGPURenderer,
} from 'three/webgpu';

/** A renderer that only notes what it is asked to do, keeping its count of frames as the library's does. */
function notingRenderer(frames: { update(): void } | null) {
  const render = vi.fn();
  const renderer = { render, _nodes: frames ? { nodeFrame: frames } : null } as unknown as WebGPURenderer;
  return { renderer, render };
}

type Product = Node & { readonly op: string; readonly aNode: Node; readonly bNode: Node };

/** Every node one is worked out from, itself among them. */
function nodesOf(node: Node): Node[] {
  const found = new Set<Node>();
  node.traverse((each: Node) => found.add(each));
  return [...found];
}

function isBloom(node: Node): boolean {
  return node instanceof BloomNode;
}

describe('TablePost', () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  const glow = null as unknown as Node<'vec3'>;

  it('passes over a thing taken out of the scene while those before it were readied', async () => {
    const stage = new Scene();
    const first = new Object3D();
    const second = new Object3D();
    stage.add(first, second);
    const compileAsync = vi.fn(async (thing: Object3D) => {
      if (thing === first) stage.remove(second);
    });
    const renderer = {
      compileAsync,
      getRenderTarget: () => null,
      getMRT: () => null,
      setRenderTarget: vi.fn(),
      setMRT: vi.fn(),
      _nodes: null,
    } as unknown as WebGPURenderer;

    await new TablePost(renderer, glow).compileAsync(stage, camera, TABLE_3D_QUALITY.light, [first, second]);

    expect(compileAsync.mock.calls.map(([thing]) => thing)).toEqual([first]);
  });

  it('readies a thing standing apart from the scene as it would be drawn in the scene, drawing onto the canvas again after', async () => {
    const staging = new Scene();
    const canvas = { isCanvas: true };
    const order: string[] = [];
    const compileAsync = vi.fn(async (thing: Object3D, _camera: unknown, target: Scene) => {
      order.push(
        `readied ${thing === staging ? 'apart' : 'within'} ${target === scene ? 'in the scene' : 'elsewhere'}`
      );
    });
    const renderer = {
      compileAsync,
      getRenderTarget: () => canvas,
      getMRT: () => null,
      setRenderTarget: vi.fn((target: unknown) => order.push(target === canvas ? 'canvas' : 'other')),
      setMRT: vi.fn(),
      _nodes: null,
    } as unknown as WebGPURenderer;

    await new TablePost(renderer, glow).compileApart(scene, camera, TABLE_3D_QUALITY.light, staging);

    expect(order).toEqual(['readied apart in the scene', 'canvas']);
  });

  it('draws onto the canvas again as soon as a readying has begun, for the frames drawn before it is over', async () => {
    const setRenderTarget = vi.fn();
    let finish: () => void = () => undefined;
    const renderer = {
      compileAsync: () => new Promise<void>((resolve) => (finish = resolve)),
      getRenderTarget: () => null,
      getMRT: () => null,
      setRenderTarget,
      setMRT: vi.fn(),
      _nodes: null,
    } as unknown as WebGPURenderer;

    const readied = new TablePost(renderer, glow).compileApart(scene, camera, TABLE_3D_QUALITY.light, new Scene());
    expect(setRenderTarget).toHaveBeenLastCalledWith(null);
    setRenderTarget.mockClear();

    finish();
    await readied;
    expect(setRenderTarget).not.toHaveBeenCalled();
  });

  it('has the renderer take every drawing of the scene for a frame of its own, before it is drawn', () => {
    const update = vi.fn();
    const { renderer, render } = notingRenderer({ update });
    const post = new TablePost(renderer, glow);

    post.render(scene, camera, TABLE_3D_QUALITY.light);
    post.render(scene, camera, TABLE_3D_QUALITY.light);

    expect(update).toHaveBeenCalledTimes(2);
    expect(render).toHaveBeenCalledTimes(2);
    expect(update.mock.invocationCallOrder[1]).toBeLessThan(render.mock.invocationCallOrder[1]);
    expect(update.mock.invocationCallOrder[1]).toBeGreaterThan(render.mock.invocationCallOrder[0]);
  });

  it('lets go of the pictures a finishing drew into once the scene has been drawn without it, and not before', () => {
    const { renderer, render } = notingRenderer(null);
    const post = new TablePost(renderer, uniform(vec3(1, 0.5, 0)) as unknown as Node<'vec3'>);
    const inner = post as unknown as {
      lay(...args: unknown[]): void;
      scenePass: PassNode;
      pipeline: { outputNode: Node; render: () => void };
    };
    const full = { ...TABLE_3D_QUALITY.standard, bloom: true, ambientOcclusion: true };
    inner.lay(scene, camera, full);
    const order: string[] = [];
    const drawing = nodesOf(inner.pipeline.outputNode).filter(
      (node): node is Node & { dispose(): void } => isBloom(node) || node instanceof GTAONode
    );
    expect(drawing).toHaveLength(2);
    for (const node of [inner.scenePass, ...drawing]) {
      vi.spyOn(node, 'dispose').mockImplementation(() => void order.push('let go of'));
    }

    inner.lay(scene, camera, { ...full, ambientOcclusion: false });
    expect(order).toEqual([]);
    vi.spyOn(inner.pipeline, 'render').mockImplementation(() => void order.push('drawn'));
    post.render(scene, camera, { ...full, ambientOcclusion: false });
    post.render(scene, camera, { ...full, ambientOcclusion: false });
    expect(order).toEqual(['drawn', 'let go of', 'let go of', 'let go of', 'drawn']);

    const last = vi.spyOn(inner.scenePass, 'dispose');
    post.dispose();
    expect(last).toHaveBeenCalledOnce();
    expect(render).not.toHaveBeenCalled();
  });

  it('reaches for the count of frames where the library keeps it, which counts on as asked', () => {
    const library = readFileSync('node_modules/three/build/three.webgpu.js', 'utf8');
    const frames = new NodeFrame();
    const before = frames.frameId;
    frames.update();

    expect(library).toMatch(/this\._nodes = new NodeManager\(/);
    expect(library).toMatch(/this\.nodeFrame = new NodeFrame\(\)/);
    expect(frames.frameId).toBe(before + 1);
  });

  it('spills the glow of what lies flat alone, and lays it whole over what glows and little over the rest', () => {
    const ground = uniform(vec3(1, 0.5, 0)) as unknown as Node<'vec3'>;
    const post = new TablePost(notingRenderer(null).renderer, ground) as unknown as {
      lay(...args: unknown[]): void;
      scenePass: PassNode;
      pipeline: { outputNode: Node };
    };

    post.lay(scene, camera, TABLE_3D_QUALITY.standard);

    const { glow: glowing } = (post.scenePass.getMRT() as unknown as { outputNodes: { glow: Node } }).outputNodes;
    expect(nodesOf(glowing)).toEqual(expect.arrayContaining([ground, FACING_UP]));
    const product = nodesOf(post.pipeline.outputNode).find(
      (node): node is Product => (node as Product).op === '*' && nodesOf((node as Product).aNode).some(isBloom)
    )!;
    expect(nodesOf(product.bNode)).toContain(post.scenePass.getTextureNode('glow'));
    expect(nodesOf(product.bNode).some(isBloom)).toBe(false);
  });

  it('lays the glow of what is drawn through over the glow behind it, rather than in place of it', () => {
    const post = new TablePost(notingRenderer(null).renderer, vec3(1) as unknown as Node<'vec3'>) as unknown as {
      lay(...args: unknown[]): void;
      scenePass: PassNode;
    };

    post.lay(scene, camera, TABLE_3D_QUALITY.standard);

    const outputs = post.scenePass.getMRT() as unknown as { getBlendMode(name: string): { blending: number } };
    expect(outputs.getBlendMode('glow').blending).toBe(NormalBlending);
  });

  it('draws all the same with a renderer that keeps no count of frames yet', () => {
    const { renderer, render } = notingRenderer(null);

    expect(() => new TablePost(renderer, glow).render(scene, camera, TABLE_3D_QUALITY.light)).not.toThrow();
    expect(render).toHaveBeenCalledTimes(1);
  });
});
