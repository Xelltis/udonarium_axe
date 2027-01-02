import { ModelStorage } from '@axe/core/storage/model-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ModelTag } from '@axe/domain/media/model-tag';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { writeModelLook } from '@axe/domain/tabletop/model-look';
import { presetModelLook } from '@axe/domain/tabletop/model-look-presets';
import { MADE_MOTION_MS } from '@axe/domain/tabletop/model-motion-poses';
import { PIECE_MODEL_AS_MADE } from '@axe/domain/tabletop/piece-model';
import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import { ModelEffectNodes } from '@axe/infrastructure/table-3d/model-effect-nodes';
import { FLAME_FRAME_MS, ModelLayer, UNUSED_MODEL_KEEP_MS } from '@axe/infrastructure/table-3d/model-layer';
import { modelReadKeyOf } from '@axe/infrastructure/table-3d/model-read';
import { FIRST_LYING, STANDING_ORDER } from '@axe/infrastructure/table-3d/sprite-layer';
import { WALL_SINK_MS } from '@axe/infrastructure/table-3d/wall-sinking';
import { meshesOf, triangleCountOf } from '@axe/infrastructure/three-kit/model-faces';
import {
  AnimationClip,
  Bone,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Group,
  type InstancedMesh,
  Matrix4,
  Mesh,
  type MeshBasicNodeMaterial,
  MeshLambertNodeMaterial,
  MeshStandardMaterial,
  MeshStandardNodeMaterial,
  Skeleton,
  SkinnedMesh,
  Texture,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';

/** A model one unit across and two tall, as it was made. */
const MADE = { size: new Vector3(1, 2, 1) };

function knight(fields: Partial<TableWorldModel> = {}): TableWorldModel {
  return {
    owner: 'knight',
    kind: 'character',
    url: 'blob:knight',
    model: { identifier: 'knight-model', scale: 1, turnDeg: 0, idle: '', walk: '', ...PIECE_MODEL_AS_MADE },
    foot: { x: 100, y: 200, z: 0 },
    footprintPx: 50,
    heightPx: 100,
    rotateDeg: 0,
    rollDeg: 0,
    pivotPx: 25,
    altitudePx: 0,
    walking: false,
    ...fields,
  };
}

describe('ModelLayer', () => {
  it('makes the copy for a piece of the one read for a block, reading the bytes once and sharing their shapes', async () => {
    const layer = new ModelLayer(
      () => undefined,
      () => undefined,
      () => ({}) as WebGPURenderer
    );
    const geometry = new BoxGeometry();
    const scene = new Group();
    scene.add(new Mesh(geometry, new MeshStandardMaterial()));
    const internals = layer as unknown as {
      reader: { read: (url: string) => Promise<unknown> };
      loaded: Map<string, { gltf: { scene: Group } } | null>;
      letGoOf: (key: string, loaded: unknown) => void;
    };
    const reads = vi.spyOn(internals.reader, 'read').mockResolvedValue({ scene, animations: [] });

    layer.set([knight({ owner: 'tower', kind: 'terrain' }), knight()]);
    await vi.waitFor(() => expect(internals.loaded.size).toBe(2));

    expect(reads).toHaveBeenCalledTimes(1);
    const meshOf = (key: string) => internals.loaded.get(key)!.gltf.scene.children[0] as Mesh;
    const [block, piece] = [meshOf('blob:knight'), meshOf(modelReadKeyOf(knight()))];
    expect(piece.geometry).toBe(block.geometry);
    expect(piece.material).not.toBe(block.material);
    const letGo = vi.spyOn(geometry, 'dispose');
    internals.letGoOf('blob:knight', internals.loaded.get('blob:knight'));
    expect(letGo).not.toHaveBeenCalled();
    layer.dispose();
  });

  it('gives every copy of a VRM what the VRM is rigged with, though its meshes do not line up with the twin’s', () => {
    const layer = new ModelLayer(
      () => undefined,
      () => undefined,
      () => ({}) as WebGPURenderer
    );
    const scene = new Group();
    scene.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
    const rig = { expressions: [], swingingOf: () => null, tiesOf: () => null, motionOf: () => null };
    type Loaded = {
      gltf: { scene: Group; animations: [] };
      parts: { mesh: Mesh }[];
      made: [];
      ownGlow: boolean;
      rig?: unknown;
    };
    const internals = layer as unknown as { variantOf: (other: Loaded, moonlit: boolean) => Loaded };
    const lined = { gltf: { scene, animations: [] }, parts: [], made: [], ownGlow: false, rig } as unknown as Loaded;
    const unlined = { ...lined, parts: [{ mesh: new Mesh() }] } as unknown as Loaded;

    expect(internals.variantOf(lined, false).rig).toBe(rig);
    expect(internals.variantOf(unlined, false).rig).toBe(rig);
    layer.dispose();
  });

  it('measures the copy for a piece as its twin was read, each part its own mesh, however the twin stands posed since', async () => {
    const layer = new ModelLayer(
      () => undefined,
      () => undefined,
      () => ({}) as WebGPURenderer
    );
    const scene = new Group();
    scene.add(new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial()));
    type Loaded = { gltf: { scene: Group }; size: Vector3; foot: Vector3; parts: { mesh: Mesh; within: Matrix4 }[] };
    const internals = layer as unknown as {
      reader: { read: (url: string) => Promise<unknown> };
      loaded: Map<string, Loaded | null>;
      variantOf: (other: Loaded, moonlit: boolean) => Loaded;
    };
    vi.spyOn(internals.reader, 'read').mockResolvedValue({ scene, animations: [] });
    layer.set([knight({ owner: 'tower', kind: 'terrain' })]);
    await vi.waitFor(() => expect(internals.loaded.get('blob:knight')).toBeTruthy());
    const block = internals.loaded.get('blob:knight')!;
    block.gltf.scene.children[0].position.set(3, 1, 0);
    block.gltf.scene.updateMatrixWorld(true);

    const piece = internals.variantOf(block, false);

    expect([piece.size, piece.foot]).toEqual([block.size, block.foot]);
    expect(piece.parts.map((part) => part.within)).toEqual(block.parts.map((part) => part.within));
    expect(piece.parts[0].mesh).toBe(piece.gltf.scene.children[0]);
    expect(piece.parts[0].mesh).not.toBe(block.parts[0].mesh);
    layer.dispose();
  });

  it('reads a model drawn for a piece apart from one drawn for a block, greying only the block by moonlight', () => {
    const layer = new ModelLayer(
      () => undefined,
      () => undefined,
      () => ({}) as WebGPURenderer
    );
    const read = vi
      .spyOn(layer as unknown as { read: (...args: unknown[]) => void }, 'read')
      .mockImplementation(() => undefined);

    layer.set([knight(), knight({ owner: 'tower', kind: 'terrain' })]);

    expect(read.mock.calls.map(([key, source, , moonlit]) => [key, (source as { url: string }).url, moonlit])).toEqual([
      ['blob:knight#piece', 'blob:knight', false],
      ['blob:knight', 'blob:knight', true],
    ]);
    layer.dispose();
  });

  describe('a VRM given motions for VRM models', () => {
    afterEach(() => {
      for (const object of ObjectStore.instance.getObjects(ModelTag)) ObjectStore.instance.remove(object);
      for (const model of ModelStorage.instance.models) ModelStorage.instance.delete(model.identifier);
    });

    it('plays them as motions of its own, made over for its bones, and is read again as they change', async () => {
      const layer = new ModelLayer(
        () => undefined,
        () => undefined,
        () => ({}) as WebGPURenderer
      );
      ModelStorage.instance.add({
        identifier: 'wave',
        name: 'Wave.vrma',
        type: 'model/gltf-binary',
        blob: new Blob([new Uint8Array([1])]),
        url: '',
      });
      const before = modelReadKeyOf(knight());
      ModelTag.giveMotions('knight-model', '["wave"]');
      const made = new AnimationClip('Wave', 1, []);
      const motionOf = vi.fn(() => made);
      const internals = layer as unknown as {
        reader: { read: (url: string) => Promise<unknown>; readMotion: (url: string) => Promise<unknown> };
        loaded: Map<string, { gltf: { animations: AnimationClip[] } } | null>;
      };
      vi.spyOn(internals.reader, 'read').mockResolvedValue({
        scene: new Group(),
        animations: [new AnimationClip('Idle', 1, [])],
        rig: { expressions: [], swingingOf: () => null, tiesOf: () => null, motionOf },
      });
      const readMotion = vi.spyOn(internals.reader, 'readMotion').mockResolvedValue({ motion: 'wave' });

      layer.set([knight()]);
      await vi.waitFor(() => expect(internals.loaded.get(modelReadKeyOf(knight()))).toBeTruthy());

      expect(modelReadKeyOf(knight())).not.toBe(before);
      expect(readMotion).toHaveBeenCalledWith(ModelStorage.instance.get('wave')!.url);
      expect(motionOf).toHaveBeenCalledWith({ motion: 'wave' }, 'Wave');
      expect(internals.loaded.get(modelReadKeyOf(knight()))!.gltf.animations.map((clip) => clip.name)).toEqual([
        'Idle',
        'Wave',
      ]);
      layer.dispose();
    });
  });

  it('keeps a model drawn another way apart, making its materials afresh from what the model was made of', async () => {
    const dressed: unknown[] = [];
    const layer = new ModelLayer(
      (material) => dressed.push(material),
      () => undefined,
      () => ({}) as WebGPURenderer
    );
    const geometry = new BoxGeometry();
    const scene = new Group();
    scene.add(new Mesh(geometry, new MeshStandardMaterial({ color: '#ffffff', metalness: 0.1, roughness: 0.6 })));
    const internals = layer as unknown as {
      reader: { read: (url: string) => Promise<unknown> };
      loaded: Map<string, { gltf: { scene: Group } } | null>;
    };
    const reads = vi.spyOn(internals.reader, 'read').mockResolvedValue({ scene, animations: [] });
    const golden = knight({
      owner: 'idol',
      model: { ...knight().model, look: writeModelLook(presetModelLook('gold')) },
    });

    layer.set([knight(), golden]);
    await vi.waitFor(() => expect(internals.loaded.size).toBe(2));

    expect(reads).toHaveBeenCalledTimes(1);
    expect(modelReadKeyOf(golden)).not.toBe(modelReadKeyOf(knight()));
    const meshOf = (model: TableWorldModel) => internals.loaded.get(modelReadKeyOf(model))!.gltf.scene.children[0];
    const [plain, gold] = [meshOf(knight()), meshOf(golden)] as Mesh[];
    expect(gold.geometry).toBe(plain.geometry);
    expect((plain.material as MeshStandardNodeMaterial).metalness).toBeCloseTo(0.1);
    expect((gold.material as MeshStandardNodeMaterial).metalness).toBe(1);
    expect((gold.material as MeshStandardNodeMaterial).color.getHexString()).toBe('ffcf5a');
    expect(dressed).toEqual([plain.material, gold.material]);
    layer.dispose();
  });

  it('says a model is drawn once it has been read, and not one it could not read or was never laid', async () => {
    const layer = new ModelLayer(
      () => undefined,
      () => undefined,
      () => ({}) as WebGPURenderer
    );
    const scene = new Group();
    scene.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
    const internals = layer as unknown as { reader: { read: (url: string) => Promise<unknown> } };
    vi.spyOn(internals.reader, 'read').mockImplementation((url) =>
      url === 'blob:knight' ? Promise.resolve({ scene, animations: [] }) : Promise.resolve(null)
    );

    layer.set([knight(), knight({ owner: 'ghost', url: 'blob:unreadable' })]);
    expect(layer.draws('knight')).toBe(false);
    await vi.waitFor(() => expect(layer.draws('knight')).toBe(true));

    expect(layer.draws('ghost')).toBe(false);
    expect(layer.draws('nobody')).toBe(false);
    layer.dispose();
  });

  it('keeps a model whose look reads as made with the model as made', () => {
    const asMade = knight({ model: { ...knight().model, look: '{"materials":{}}' } });

    expect(modelReadKeyOf(asMade)).toBe(modelReadKeyOf(knight()));
  });

  it('draws a model lit evenly at plain detail, reading afresh what it had read at full', async () => {
    const layer = new ModelLayer(
      () => undefined,
      () => undefined,
      () => ({}) as WebGPURenderer
    );
    const internals = layer as unknown as {
      reader: { read: (url: string) => Promise<unknown> };
      loaded: Map<string, { gltf: { scene: Group } } | null>;
    };
    const made = () => {
      const scene = new Group();
      scene.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial({ metalness: 1 })));
      return { scene, animations: [] };
    };
    const reads = vi.spyOn(internals.reader, 'read').mockImplementation(() => Promise.resolve(made()));
    const materialOf = () => (internals.loaded.get(modelReadKeyOf(knight()))!.gltf.scene.children[0] as Mesh).material;

    layer.set([knight()]);
    await vi.waitFor(() => expect(internals.loaded.get(modelReadKeyOf(knight()))).toBeTruthy());
    expect(materialOf()).toBeInstanceOf(MeshStandardNodeMaterial);

    layer.setDetail('plain');
    expect(internals.loaded.get(modelReadKeyOf(knight()))).toBeUndefined();
    await vi.waitFor(() => expect(internals.loaded.get(modelReadKeyOf(knight()))).toBeTruthy());

    expect(reads).toHaveBeenCalledTimes(2);
    expect(materialOf()).toBeInstanceOf(MeshLambertNodeMaterial);
    layer.dispose();
  });

  it('reads a model afresh as its pictures are to be drawn at another size, and hands the card none longer than that', async () => {
    const layer = new ModelLayer(
      () => undefined,
      () => undefined,
      () => ({}) as WebGPURenderer
    );
    const internals = layer as unknown as {
      reader: { read: (url: string) => Promise<unknown> };
      loaded: Map<string, { gltf: { scene: Group } } | null>;
    };
    class Bitmap {
      readonly close = vi.fn();
      constructor(
        readonly width: number,
        readonly height = width
      ) {}
    }
    vi.stubGlobal('ImageBitmap', Bitmap);
    vi.stubGlobal('createImageBitmap', (_read: unknown, to: { resizeWidth: number }) =>
      Promise.resolve(new Bitmap(to.resizeWidth))
    );
    const worn: Texture[] = [];
    vi.spyOn(internals.reader, 'read').mockImplementation(() => {
      const scene = new Group();
      const map = new Texture(new Bitmap(2048) as unknown as HTMLImageElement);
      worn.push(map);
      scene.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map })));
      return Promise.resolve({ scene, animations: [] });
    });
    const standing = () => vi.waitFor(() => expect(internals.loaded.get(modelReadKeyOf(knight()))).toBeTruthy());

    layer.set([knight()]);
    await standing();
    layer.setDetail('full', 1024);
    await standing();

    expect(worn.map(({ image }) => (image as { width: number }).width)).toEqual([2048, 1024]);
    layer.dispose();
    vi.unstubAllGlobals();
  });

  it('lets go of a model that comes after the detail changed, and stands the one read afresh', async () => {
    const layer = new ModelLayer(
      () => undefined,
      () => undefined,
      () => ({}) as WebGPURenderer
    );
    const internals = layer as unknown as {
      reader: { read: (url: string) => Promise<unknown> };
      loaded: Map<string, { gltf: { scene: Group } } | null>;
    };
    const coming: ((read: unknown) => void)[] = [];
    vi.spyOn(internals.reader, 'read').mockImplementation(() => new Promise((resolve) => coming.push(resolve)));
    const made = () => {
      const scene = new Group();
      const geometry = new BoxGeometry();
      scene.add(new Mesh(geometry, new MeshStandardMaterial()));
      return { read: { scene, animations: [] }, letGo: vi.spyOn(geometry, 'dispose') };
    };
    const [first, second] = [made(), made()];

    layer.set([knight()]);
    layer.setDetail('plain');
    await vi.waitFor(() => expect(coming).toHaveLength(2));
    coming[0](first.read);
    coming[1](second.read);
    await vi.waitFor(() => expect(internals.loaded.get(modelReadKeyOf(knight()))).toBeTruthy());

    expect(first.letGo).toHaveBeenCalledTimes(1);
    expect(second.letGo).not.toHaveBeenCalled();
    expect(internals.loaded.get(modelReadKeyOf(knight()))!.gltf.scene).toBe(second.read.scene);
    layer.dispose();
  });

  it('leaves a mesh undrawn whose one material its piece has left undrawn', async () => {
    const layer = new ModelLayer(
      () => undefined,
      () => undefined,
      () => ({}) as WebGPURenderer
    );
    const scene = new Group();
    const hood = new MeshStandardMaterial();
    hood.name = 'Hood';
    scene.add(new Mesh(new BoxGeometry(), hood), new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
    const internals = layer as unknown as {
      reader: { read: (url: string) => Promise<unknown> };
      loaded: Map<string, { gltf: { scene: Group } } | null>;
    };
    vi.spyOn(internals.reader, 'read').mockResolvedValue({ scene, animations: [] });
    const bare = knight({
      model: { ...knight().model, look: '{"materials":{"Hood":{"hidden":true}}}' },
    });

    layer.set([bare]);
    await vi.waitFor(() => expect(internals.loaded.get(modelReadKeyOf(bare))).toBeTruthy());

    const meshes = internals.loaded.get(modelReadKeyOf(bare))!.gltf.scene.children;
    expect(meshes.map((mesh) => mesh.visible)).toEqual([false, true]);
    layer.dispose();
  });

  /** A model of one mesh that plays the motions named, read at once in place of a file. */
  function layerOf(motions: readonly string[]): ModelLayer {
    const layer = new ModelLayer(
      () => undefined,
      () => undefined,
      () => ({}) as WebGPURenderer
    );
    const scene = new Group();
    scene.add(new Mesh());
    const loaded = {
      gltf: { scene, animations: motions.map((name) => new AnimationClip(name, 1, [])) },
      size: new Vector3(1, 2, 1),
      foot: new Vector3(0, 0, 0),
      animated: true,
      parts: [],
      made: [],
      ownGlow: false,
    };
    (layer as unknown as { loaded: Map<string, unknown> }).loaded.set(modelReadKeyOf(knight()), loaded);
    return layer;
  }

  it('plays the motions a piece names standing and walking, and the others it names once they are changed', () => {
    const layer = layerOf(['Idle', 'Guard', 'Walk', 'Run']);

    layer.set([knight()]);
    expect(layer.motionOf('knight')).toBe('Idle');

    layer.set([
      knight({
        model: { identifier: 'knight-model', scale: 1, turnDeg: 0, idle: 'Guard', walk: '', ...PIECE_MODEL_AS_MADE },
      }),
    ]);
    expect(layer.motionOf('knight')).toBe('Guard');

    const running = {
      identifier: 'knight-model',
      scale: 1,
      turnDeg: 0,
      idle: 'Guard',
      walk: 'Run',
      ...PIECE_MODEL_AS_MADE,
    };
    layer.set([knight({ model: running, walking: true })]);
    expect(layer.motionOf('knight')).toBe('Run');

    layer.set([knight({ model: { ...running, walk: 'Walk' }, walking: true })]);
    expect(layer.motionOf('knight')).toBe('Walk');

    layer.set([knight({ model: { ...running, idle: '' }, walking: false })]);
    expect(layer.motionOf('knight')).toBe('Idle');
  });

  it('lets go of a model it could not read once it has gone unused, as of one it read', async () => {
    const layer = new ModelLayer(
      () => undefined,
      () => undefined,
      () => ({}) as WebGPURenderer
    );
    const internals = layer as unknown as {
      reader: { read: (url: string) => Promise<unknown> };
      loaded: Map<string, unknown>;
      readUrls: Map<string, string>;
      sweep: () => void;
    };
    vi.spyOn(internals.reader, 'read').mockRejectedValue(new Error('unreadable'));
    layer.set([knight()]);
    await vi.waitFor(() => expect(internals.loaded.get(modelReadKeyOf(knight()))).toBeNull());

    layer.set([]);
    vi.spyOn(performance, 'now').mockReturnValue(performance.now() + UNUSED_MODEL_KEEP_MS + 1);
    internals.sweep();

    expect([internals.loaded.size, internals.readUrls.size]).toEqual([0, 0]);
    vi.restoreAllMocks();
    layer.dispose();
  });

  it('lets go of a model read after the layer was, rather than standing it in the layer', async () => {
    const layer = new ModelLayer(
      () => undefined,
      () => undefined,
      () => ({}) as WebGPURenderer
    );
    const geometry = new BufferGeometry();
    const scene = new Group();
    scene.add(new Mesh(geometry));
    const letGo = vi.spyOn(geometry, 'dispose');
    let read: (loaded: unknown) => void = () => undefined;
    vi.spyOn(layer as unknown as { parse(url: string): Promise<unknown> }, 'parse').mockReturnValue(
      new Promise((resolve) => (read = resolve))
    );

    layer.set([knight()]);
    layer.dispose();
    read({
      gltf: { scene, animations: [new AnimationClip('Idle', 1, [])] },
      size: MADE.size,
      foot: new Vector3(),
      animated: true,
      made: [],
      ownGlow: false,
    });
    await Promise.resolve();

    expect(layer.group.children).toHaveLength(0);
    expect((layer as unknown as { loaded: Map<string, unknown> }).loaded.size).toBe(0);
    expect(letGo).toHaveBeenCalledTimes(1);
  });

  it('stands a model a part is painted over as a copy of its own, leaving out the faces of the lost parts', () => {
    const layer = new ModelLayer(
      () => undefined,
      () => undefined,
      () => ({}) as WebGPURenderer
    );
    const shape = new BufferGeometry();
    shape.setAttribute('position', new BufferAttribute(new Float32Array(4 * 9), 3));
    shape.setIndex([...Array(12).keys()]);
    const scene = new Group();
    scene.add(new Mesh(shape));
    (layer as unknown as { loaded: Map<string, unknown> }).loaded.set(modelReadKeyOf(knight()), {
      gltf: { scene, animations: [] },
      size: new Vector3(1, 2, 1),
      foot: new Vector3(0, 0, 0),
      animated: false,
      parts: [],
      made: [],
      ownGlow: false,
    });
    const stood = () => (layer as unknown as { stood: Map<string, { root: Group }> }).stood.get('knight')?.root;
    const triangles = () => meshesOf(stood()!).map((mesh) => triangleCountOf(mesh.geometry));

    layer.set([knight({ ownCopy: true })]);
    expect(triangles()).toEqual([4]);
    expect(stood()!.userData['owner']).toBe('knight');

    layer.set([knight({ ownCopy: true, cutFaces: '0:1-2' })]);
    expect(triangles()).toEqual([2]);
    expect(triangleCountOf(shape)).toBe(4);

    layer.set([knight({ ownCopy: true })]);
    expect(triangles()).toEqual([4]);
  });

  describe('with a piece’s model that has no motion of its own', () => {
    /** Two figures of one model, read already, which move of themselves as a reader who lets them does. */
    function figures() {
      const layer = new ModelLayer(
        () => undefined,
        () => undefined,
        () => ({}) as WebGPURenderer
      );
      const scene = new Group();
      const body = new Mesh(new BufferGeometry());
      scene.add(body);
      (layer as unknown as { loaded: Map<string, unknown> }).loaded.set(modelReadKeyOf(knight()), {
        gltf: { scene, animations: [] },
        size: MADE.size,
        foot: new Vector3(),
        animated: false,
        made: [],
        ownGlow: false,
        parts: [{ mesh: body, within: new Matrix4() }],
      });
      layer.setTurning(true);
      const internals = layer as unknown as {
        stood: Map<string, { root: Group }>;
        herds: Map<string, { copies: number }>;
      };
      const other = knight({ owner: 'second', foot: { x: 300, y: 200, z: 0 } });
      return {
        layer,
        other,
        apart: () => [...internals.stood.keys()],
        together: () => [...internals.herds.values()].reduce((sum, herd) => sum + herd.copies, 0),
        footOf: (owner: string) => {
          const point = new Vector3(0, 0, 0).applyMatrix4(internals.stood.get(owner)!.root.matrixWorld);
          return [point.x, point.y, point.z].map((value) => Math.round(value * 1000) / 1000 + 0);
        },
      };
    }

    it('is drawn with the other copies while it stands, and apart while a hand walks it, hopping', () => {
      const { layer, other, apart, together, footOf } = figures();
      layer.set([knight(), other]);
      expect([apart(), together()]).toEqual([[], 2]);
      expect(layer.advance(0)).toBe(false);

      layer.set([knight({ walking: true }), other]);
      expect([apart(), together()]).toEqual([['knight'], 1]);
      expect(layer.advance(MADE_MOTION_MS.walk / 2)).toBe(true);
      expect(footOf('knight')[1]).toBeGreaterThan(5);

      layer.set([knight(), other]);
      expect([apart(), together()]).toEqual([[], 2]);
    });

    it('keeps what draws its copies together ready while none is laid or all go apart, for as long as the model is kept', () => {
      const { layer } = figures();
      const internals = layer as unknown as {
        herds: Map<string, { parts: InstancedMesh[] }>;
        loaded: Map<string, unknown>;
        sweep: () => void;
      };
      const parts = () => [...internals.herds.values()].flatMap((herd) => herd.parts);
      layer.set([knight()]);
      const [part] = parts();
      expect([part.count, part.parent]).toEqual([1, layer.group]);

      for (const none of [[], [knight({ walking: true })]]) {
        layer.set(none);
        expect([parts(), part.count, part.parent]).toEqual([[part], 0, layer.group]);
        layer.set([knight()]);
        expect([parts(), part.count]).toEqual([[part], 1]);
      }

      layer.set([]);
      vi.spyOn(performance, 'now').mockReturnValue(performance.now() + UNUSED_MODEL_KEEP_MS + 1);
      internals.sweep();
      vi.restoreAllMocks();
      expect([parts(), part.parent, internals.loaded.size]).toEqual([[], null, 0]);
      layer.dispose();
    });

    it('leaves the copies drawn together as they stand while none of them has changed, and stands them anew once one has', () => {
      const { layer, other } = figures();
      const { herds } = layer as unknown as { herds: Map<string, { parts: InstancedMesh[] }> };
      const one = knight();
      layer.set([one, other]);
      const [part] = [...herds.values()][0].parts;
      const placed = new Matrix4();
      const written = part.instanceMatrix.version;

      layer.set([one, other]);
      expect(part.instanceMatrix.version).toBe(written);

      layer.set([{ ...one, foot: { x: 900, y: 200, z: 0 } }, other]);
      expect(part.instanceMatrix.version).toBeGreaterThan(written);
      part.getMatrixAt(0, placed);
      expect(new Vector3().setFromMatrixPosition(placed).x).toBeCloseTo(900, 0);

      layer.set([other]);
      expect(part.count).toBe(1);
      layer.set([]);
      layer.set([other]);
      expect(part.count).toBe(1);
    });

    it('is stood apart for an act, carried towards the other in it, and drawn with the others again once it is through', () => {
      const { layer, other, apart, together, footOf } = figures();
      const blow = { key: 'blow', role: 'attack', atMs: 0, toward: { x: 1, y: 0 } } as const;
      layer.advance(0);

      layer.set([knight({ act: blow }), other]);
      expect([apart(), together()]).toEqual([['knight'], 1]);
      expect(layer.advance(MADE_MOTION_MS.attack * 0.46)).toBe(true);
      expect(footOf('knight')[0]).toBeGreaterThan(120);
      expect(footOf('knight')[2]).toBe(200);

      expect(layer.advance(MADE_MOTION_MS.attack + 1)).toBe(false);
      expect([apart(), together()]).toEqual([[], 2]);
      expect(layer.takeChanged()).toBe(true);

      layer.set([knight({ act: blow, rotateDeg: 90 }), other]);
      expect([apart(), together()]).toEqual([[], 2]);

      layer.set([knight({ act: { ...blow, key: 'another', atMs: 2000 } }), other]);
      expect(apart()).toEqual(['knight']);
    });

    it('keeps it apart until an act is through, though the act is asked for no more', () => {
      const { layer, other, apart, together } = figures();
      layer.advance(0);
      layer.set([knight({ act: { key: 'blow', role: 'attack', atMs: 0 } }), other]);
      layer.advance(100);

      layer.set([knight(), other]);
      expect([apart(), together()]).toEqual([['knight'], 1]);
      expect(layer.advance(200)).toBe(true);

      expect(layer.advance(MADE_MOTION_MS.attack + 1)).toBe(false);
      expect([apart(), together()]).toEqual([[], 2]);
    });

    it('keeps one down apart, as its going down left it, even for a reader who asks for less motion', () => {
      const { layer, other, apart, together } = figures();
      const down = { key: 'down', role: 'defeat', atMs: 0 } as const;

      layer.set([knight({ act: down }), other]);
      layer.advance(MADE_MOTION_MS.defeat * 3);
      expect([apart(), together()]).toEqual([['knight'], 1]);
      const placed = vi.spyOn(layer as unknown as { place: () => void }, 'place');
      expect(layer.advance(MADE_MOTION_MS.defeat * 4)).toBe(false);
      expect(placed).not.toHaveBeenCalled();

      layer.setTurning(false);
      expect([apart(), together()]).toEqual([['knight'], 1]);

      layer.set([knight(), other]);
      expect([apart(), together()]).toEqual([[], 2]);
    });

    it('is drawn with the others throughout for a reader who asks for less motion, and where its piece has turned being moved by hand off', () => {
      const still = figures();
      still.layer.setTurning(false);
      still.layer.set([knight({ walking: true }), still.other]);
      expect([still.apart(), still.together()]).toEqual([[], 2]);

      const unmoved = figures();
      const fixed = { ...knight().model, motions: '{"made":false}' };
      unmoved.layer.set([
        knight({ walking: true, model: fixed, act: { key: 'down', role: 'defeat', atMs: 0 } }),
        unmoved.other,
      ]);
      expect([unmoved.apart(), unmoved.together()]).toEqual([[], 2]);
    });
  });

  describe('with a model with a flame in it', () => {
    /** A torch of a stock and a flame, read already, laid as two lights drawn together, the second put out where asked. */
    function torches(second: Partial<TableWorldModel> = {}) {
      const layer = new ModelLayer(
        () => undefined,
        () => undefined,
        () => ({}) as WebGPURenderer
      );
      const loaded = {
        gltf: { scene: new Group(), animations: [] },
        size: MADE.size,
        foot: new Vector3(),
        animated: false,
        made: [],
        ownGlow: false,
        parts: [
          { mesh: new Mesh(new BufferGeometry()), within: new Matrix4() },
          {
            mesh: new Mesh(new BufferGeometry()),
            within: new Matrix4(),
            flame: { at: new Vector3(0, 1, 0), sway: 1, near: 0.1 },
          },
        ],
      };
      const read = (layer as unknown as { loaded: Map<string, unknown> }).loaded;
      const other = knight({ owner: 'second', foot: { x: 300, y: 200, z: 0 }, ...second });
      read.set(modelReadKeyOf(knight()), loaded);
      read.set(modelReadKeyOf(other), loaded);
      layer.set([knight(), other]);
      const flame = layer.group.children[1] as InstancedMesh;
      /** Where a point of the flame's card, as the model was made, is drawn. */
      const flameAt = (x: number, y: number, copy = 0) => {
        const matrix = new Matrix4();
        flame.getMatrixAt(copy, matrix);
        return new Vector3(x, y, 0)
          .applyMatrix4(matrix)
          .toArray()
          .map((value) => Math.round(value * 100) / 100 + 0);
      };
      return { layer, flame, flameAt, loaded, read };
    }

    /** A camera looking level from the east: its right to the north, its back to the east. */
    const FROM_EAST = new Matrix4().makeBasis(new Vector3(0, 0, -1), new Vector3(0, 1, 0), new Vector3(1, 0, 0));

    it('draws a flame for each copy that burns, throwing no shadow, and none for one put out', () => {
      const both = torches();
      expect(both.flame.count).toBe(2);
      expect(both.flame.castShadow).toBe(false);

      const one = torches({ putOut: true });
      expect(modelReadKeyOf(knight({ putOut: true }))).not.toBe(modelReadKeyOf(knight()));
      expect((one.layer.group.children as InstancedMesh[]).map((part) => part.count)).toEqual([1, 1, 1, 0]);
      both.layer.dispose();
      one.layer.dispose();
    });

    it('turns the flames to the eye about the point they burn from, whichever way their model is turned', () => {
      const { layer, flameAt } = torches({ rotateDeg: 90 });
      expect(flameAt(0, 1)).toEqual([100, 50, 205]);

      layer.face(FROM_EAST);

      expect(flameAt(0, 1)).toEqual([105, 50, 200]);
      expect(flameAt(0, 1, 1)).toEqual([305, 50, 200]);
      expect(flameAt(0.5, 1)[2]).toBeLessThan(200);
      expect(layer.takeChanged()).toBe(true);
      layer.face(FROM_EAST);
      expect(layer.takeChanged()).toBe(false);
      layer.dispose();
    });

    it('has a burning model taken as the source of the glow round it, and one put out lit as any other, in the colour it has cold', async () => {
      const dress = vi.fn();
      const layer = new ModelLayer(
        dress,
        () => undefined,
        () => ({}) as WebGPURenderer
      );
      const stock = new Mesh(new BufferGeometry(), new MeshStandardMaterial({ color: '#101010', emissive: '#808080' }));
      (stock.material as MeshStandardMaterial).userData = { cold: [0.5, 0.5, 0.5] };
      const burning = new Mesh(new BufferGeometry(), new MeshStandardMaterial());
      burning.userData = { flame: [0, 1, 0] };
      const reader = (layer as unknown as { reader: { read: () => Promise<unknown> } }).reader;
      vi.spyOn(reader, 'read').mockImplementation(async () => ({
        scene: new Group().add(stock.clone(), burning.clone()),
        animations: [],
      }));
      const takenBy = async (model: TableWorldModel) => {
        dress.mockClear();
        layer.set([model]);
        await vi.waitFor(() => expect(dress).toHaveBeenCalled());
        const [material, , taking] = dress.mock.calls[0] as [MeshStandardNodeMaterial, boolean, string];
        return { taking, colour: material.color.r };
      };

      expect((await takenBy(knight({ url: 'blob:torch' }))).taking).toBe('source');
      expect(await takenBy(knight({ url: 'blob:torch', putOut: true }))).toEqual({ taking: 'lit', colour: 0.5 });
      layer.dispose();
    });

    it('turns the flame of a copy of its own as those drawn together are, and leaves it out where the fire is out', () => {
      const { layer, loaded, read } = torches();
      const [stock, burning] = loaded.parts.map((part) => part.mesh);
      loaded.gltf.scene.add(stock, burning);
      const alone = knight({ ownCopy: true });
      const out = knight({ owner: 'second', ownCopy: true, putOut: true });
      read.set(modelReadKeyOf(out), loaded);
      layer.set([alone, out]);
      layer.face(FROM_EAST);
      const flameOf = (owner: string) =>
        meshesOf((layer as unknown as { stood: Map<string, { root: Group }> }).stood.get(owner)!.root)[1];

      const at = new Vector3(0, 1, 0).applyMatrix4(flameOf('knight').matrixWorld);
      expect(at.toArray().map((value) => Math.round(value * 100) / 100)).toEqual([105, 50, 200]);
      expect([flameOf('knight').visible, flameOf('second').visible]).toEqual([true, false]);
      layer.dispose();
    });

    it('sways them now and then, their foot where it was, and tells when they are next to be drawn', () => {
      const { layer, flameAt } = torches();
      layer.setTurning(true);
      const still = flameAt(0, 2);

      expect(layer.burn(1000)).toBe(1000 + FLAME_FRAME_MS);
      const swayed = flameAt(0, 2);
      expect(swayed).not.toEqual(still);
      expect(flameAt(0, 1)).toEqual([100, 50, 205]);
      layer.takeChanged();

      expect(layer.burn(1010)).toBe(1000 + FLAME_FRAME_MS);
      expect(flameAt(0, 2)).toEqual(swayed);
      expect(layer.takeChanged()).toBe(false);
      layer.dispose();
    });

    it('stands them still for a reader who asks for less motion, on a table drawn lightly, and where none burns', () => {
      const { layer, flameAt } = torches();
      const still = flameAt(0, 2);
      expect(layer.burn(1000)).toBeNull();

      layer.setTurning(true);
      layer.burn(1000);
      layer.setStanding(false);

      expect(flameAt(0, 2)).toEqual(still);
      expect(layer.burn(2000)).toBeNull();
      layer.setStanding(true);
      layer.set([knight({ putOut: true })]);
      expect(layer.burn(3000)).toBeNull();
      layer.dispose();
    });
  });

  describe('with a model a part of which turns', () => {
    /** A mill of a body and a wheel, read already, laid as two blocks drawn together. */
    function mill(): { layer: ModelLayer; wheelAt: (copy?: number) => number[] } {
      const layer = new ModelLayer(
        () => undefined,
        () => undefined,
        () => ({}) as WebGPURenderer
      );
      const body = new Mesh(new BufferGeometry());
      const wheel = new Mesh(new BufferGeometry());
      (layer as unknown as { loaded: Map<string, unknown> }).loaded.set(modelReadKeyOf(knight()), {
        gltf: { scene: new Group(), animations: [] },
        size: MADE.size,
        foot: new Vector3(),
        animated: false,
        made: [],
        ownGlow: false,
        parts: [
          { mesh: body, within: new Matrix4() },
          {
            mesh: wheel,
            within: new Matrix4(),
            spin: { at: new Vector3(0, 1, 0), axis: new Vector3(0, 0, 1), degPerSecond: 90, reach: 0.5 },
          },
        ],
      });
      layer.set([knight(), knight({ owner: 'second', foot: { x: 300, y: 200, z: 0 } })]);
      const wheelAt = (copy = 0) => {
        const drawn = layer.group.children[1] as InstancedMesh;
        const matrix = new Matrix4();
        drawn.getMatrixAt(copy, matrix);
        const point = new Vector3(0.5, 1, 0).applyMatrix4(matrix);
        return [point.x, point.y, point.z].map((value) => Math.round(value * 1000) / 1000 + 0);
      };
      return { layer, wheelAt };
    }

    it('turns the part to where it stands at each moment, asking for a frame now and then, and throws no shadow from it', () => {
      const { layer, wheelAt } = mill();
      layer.setTurning(true);
      layer.takeChanged();

      expect(layer.advance(1000)).toBe('slowly');

      expect(wheelAt()).toEqual([100, 75, 200]);
      expect(layer.takeChanged()).toBe(true);
      const [body, wheel] = layer.group.children as InstancedMesh[];
      expect(body.castShadow).toBe(true);
      expect(wheel.castShadow).toBe(false);
      layer.dispose();
    });

    it('stands the part as it was made for a reader who asks for less motion, and asks for no frame', () => {
      const { layer, wheelAt } = mill();

      expect(layer.advance(1000)).toBe(false);
      expect(wheelAt()).toEqual([125, 50, 200]);

      layer.setTurning(true);
      layer.advance(1000);
      layer.setTurning(false);

      expect(wheelAt()).toEqual([125, 50, 200]);
      expect(layer.advance(2000)).toBe(false);
      layer.dispose();
    });

    it('turns every copy where its own model stands, and leaves the parts that do not turn as they were laid', () => {
      const { layer, wheelAt } = mill();
      layer.setTurning(true);
      const [body] = layer.group.children as InstancedMesh[];
      const laid = body.instanceMatrix.version;

      layer.advance(1000);

      expect(wheelAt(0)).toEqual([100, 75, 200]);
      expect(wheelAt(1)).toEqual([300, 75, 200]);
      expect(body.instanceMatrix.version).toBe(laid);
      layer.dispose();
    });

    it('lays the models again as far turned as they stood', () => {
      const { layer, wheelAt } = mill();
      layer.setTurning(true);
      layer.advance(1000);

      layer.set([knight()]);

      expect(wheelAt()).toEqual([100, 75, 200]);
      layer.dispose();
    });
  });

  describe('a wall drawn out of a kit of many parts', () => {
    /**
     * A layer holding a wall's kit of a hub, a plain stretch and a gap, an arch or a door, read, and a
     * row of three cells of it laid.
     */
    async function walled(fields: Partial<TableWorldModel> = {}, gap: object = { look: 'arch', cells: 1 }) {
      const scene = new Group();
      scene.userData = { fit: 'joined', bays: 1 };
      const part = (userData: object) =>
        scene.add(Object.assign(new Mesh(new BoxGeometry(), new MeshStandardMaterial()), { userData }));
      part({ part: 'hub' });
      part({ look: '' });
      part(gap);
      const dress = vi.fn();
      const layer = new ModelLayer(
        dress,
        () => undefined,
        () => ({}) as WebGPURenderer
      );
      const internals = layer as unknown as {
        reader: { read: (url: string) => Promise<unknown> };
        loaded: Map<string, unknown>;
      };
      vi.spyOn(internals.reader, 'read').mockResolvedValue({ scene, animations: [] });
      const arm = (deg: number) => ({ deg, lengthPx: 25 });
      layer.set([
        knight({
          owner: 'wall',
          kind: 'terrain',
          boxPx: { widthPx: 150, depthPx: 50, cellPx: 50 },
          joins: [
            { x: 25, y: 25, arms: [arm(0)] },
            { x: 75, y: 25, arms: [arm(0), arm(180)] },
            { x: 125, y: 25, arms: [arm(180)] },
          ],
          ...fields,
        }),
      ]);
      await vi.waitFor(() => expect(internals.loaded.size).toBe(1));
      const counts = () => layer.group.children.map((mesh) => (mesh as InstancedMesh).count);
      return { layer, dress, counts };
    }

    const grid = cellGridOf(6, 6, 50, GridType.SQUARE);

    it('draws the cells of them apart from those standing, and wants drawing while they sink', async () => {
      const { layer, counts } = await walled();
      layer.setTurning(true);
      expect(counts()).toEqual([3, 4, 0]);

      layer.setLowWalls({ grid, cells: new Set([2]) });
      expect(layer.advance(0)).toBe(true);
      expect(layer.hasSunk).toBe(true);
      layer.advance(WALL_SINK_MS / 2);
      const [hubs, runs, , ...sunk] = counts();
      expect([hubs, runs]).toEqual([2, 2]);
      expect(sunk.sort()).toEqual([1, 1, 2, 2]);

      layer.advance(WALL_SINK_MS);
      expect(layer.advance(WALL_SINK_MS * 2)).toBe(false);
      layer.setLowWalls(null);
      layer.advance(WALL_SINK_MS * 3);
      layer.advance(WALL_SINK_MS * 4);
      expect(layer.hasSunk).toBe(false);
      expect(counts()).toEqual([3, 4, 0, 0, 0, 0, 0]);
      layer.dispose();
    });

    it('keeps them low as what is laid on the table changes', async () => {
      const { layer, counts } = await walled();
      layer.setLowWalls({ grid, cells: new Set([2]) });
      layer.advance(0);

      const [wall] = (layer as unknown as { laid: TableWorldModel[] }).laid;
      layer.set([{ ...wall }]);

      expect(counts().slice(0, 2)).toEqual([2, 2]);
      layer.dispose();
      expect(layer.group.children).toEqual([]);
    });

    it('draws the wall beside an arch only once it is drawn low', async () => {
      const beside = [{ x: 25, y: 25, arms: [{ deg: 0, lengthPx: 25, gap: 'arch' as const }] }];
      const { layer, counts } = await walled({ joins: beside });
      expect(counts()).toEqual([1, 0, 0]);

      layer.setLowWalls({ grid, cells: new Set([0]) });
      layer.advance(0);
      expect(counts()).toEqual([0, 0, 0, 1, 1, 1, 0]);
      layer.dispose();
    });

    it('sinks the pier a door hangs on only among the doors drawn low', async () => {
      const hung = [{ x: 25, y: 25, arms: [{ deg: 0, lengthPx: 25, gap: 'door' as const }] }];
      const { layer, counts } = await walled({ joins: hung }, { look: 'door' });
      expect(counts()).toEqual([1, 0, 0]);

      layer.setLowWalls({ grid, cells: new Set([0, 1]) });
      layer.advance(0);
      expect(counts()).toEqual([1, 0, 0, 0, 0]);

      layer.setLowWalls({ grid, cells: new Set(), doors: new Set([1]) });
      layer.advance(0);
      expect(counts()).toEqual([0, 0, 0, 1, 1]);
      expect(layer.hasSunk).toBe(true);
      layer.dispose();
    });

    it('has such a kit lit by the lamps alone', async () => {
      const { layer, dress } = await walled();

      expect(dress.mock.calls.map(([, , taking]) => taking)).toEqual(['lamps', 'lamps', 'lamps']);
      layer.dispose();
    });
  });

  describe('a piece drawn throwing no shadow', () => {
    /** A model of one mesh that throws its shadow, read at once in place of a file, playing a motion or none. */
    function readFor(layer: ModelLayer, model: TableWorldModel, animated: boolean): void {
      const scene = new Group();
      const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
      mesh.castShadow = true;
      scene.add(mesh);
      const read = {
        gltf: { scene, animations: animated ? [new AnimationClip('Idle', 1, [])] : [] },
        size: MADE.size,
        foot: new Vector3(),
        animated,
        made: [],
        ownGlow: false,
        parts: [{ mesh, within: new Matrix4() }],
      };
      (layer as unknown as { loaded: Map<string, unknown> }).loaded.set(modelReadKeyOf(model), read);
    }

    /** Whether each mesh the layer draws now throws a shadow, and how many copies it draws, for the copies drawn together. */
    const herdsOf = (layer: ModelLayer) =>
      (layer.group.children as InstancedMesh[])
        .filter((part) => part.count > 0)
        .map((part) => [part.castShadow, part.count])
        .sort();

    it('draws its copies apart from those that throw one, and leaves the copies of a block throwing theirs', () => {
      const layer = new ModelLayer(
        () => undefined,
        () => undefined,
        () => ({}) as WebGPURenderer
      );
      const tower = knight({ owner: 'tower', kind: 'terrain' });
      readFor(layer, tower, false);
      readFor(layer, knight(), false);

      layer.set([tower, knight({ throwsNoShadow: true }), knight({ owner: 'squire', foot: { x: 0, y: 0, z: 0 } })]);
      expect(herdsOf(layer)).toEqual([
        [false, 1],
        [true, 1],
        [true, 1],
      ]);

      layer.set([tower, knight(), knight({ owner: 'squire', foot: { x: 0, y: 0, z: 0 } })]);
      expect(herdsOf(layer)).toEqual([
        [true, 1],
        [true, 2],
      ]);
      layer.dispose();
    });

    it('stands a copy of its own throwing none, and throwing one again once asked', () => {
      const layer = new ModelLayer(
        () => undefined,
        () => undefined,
        () => ({}) as WebGPURenderer
      );
      readFor(layer, knight(), true);
      const casts = () => meshesOf(layer.group).map((mesh) => mesh.castShadow);

      layer.set([knight({ throwsNoShadow: true })]);
      expect(casts()).toEqual([false]);

      layer.set([knight()]);
      expect(casts()).toEqual([true]);
      layer.dispose();
    });
  });
});

describe('a piece’s model drawn with the effects on its picture', () => {
  /** A layer reading every model as one box worn in one material, the material it was made with handed back. */
  function layerReading(made: () => { scene: Group; animations: AnimationClip[] }) {
    const dressed: unknown[] = [];
    const layer = new ModelLayer(
      (material) => dressed.push(material),
      () => undefined,
      () => ({}) as WebGPURenderer
    );
    const internals = layer as unknown as {
      reader: { read: (url: string) => Promise<unknown> };
      loaded: Map<string, { gltf: { scene: Group }; effects?: unknown; depths?: unknown } | null>;
      stood: Map<string, { root: Group; effects?: { written: { opacity: number } } | null }>;
      herds: Map<string, { parts: InstancedMesh[]; copies: number }>;
    };
    const reads = vi.spyOn(internals.reader, 'read').mockImplementation(() => Promise.resolve(made()));
    return { layer, internals, reads, dressed };
  }

  function box(): { scene: Group; animations: AnimationClip[] } {
    const scene = new Group();
    scene.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
    return { scene, animations: [] };
  }

  /** Every mesh under an object, those drawn only to say where a model lies apart from the rest. */
  function meshesUnder(root: Group): { drawn: Mesh[]; depthFirst: Mesh[] } {
    const all: Mesh[] = [];
    root.traverse((object) => {
      if (object instanceof Mesh) all.push(object);
    });
    return {
      drawn: all.filter((mesh) => !mesh.userData['depthFirst']),
      depthFirst: all.filter((mesh) => mesh.userData['depthFirst']),
    };
  }

  const lurker = knight({ owner: 'lurker', pictureEffects: 'glow:yellow', opacity: 0.5 });

  it('is kept apart from the model drawn whole without any, by its effects and by how opaque it is drawn', () => {
    const plain = modelReadKeyOf(knight());

    expect(modelReadKeyOf(knight({ pictureEffects: 'color:mono' }))).not.toBe(plain);
    expect(modelReadKeyOf(knight({ opacity: 0.5 }))).not.toBe(plain);
    expect(modelReadKeyOf(knight({ opacity: 0.5 }))).not.toBe(modelReadKeyOf(lurker));
    expect(modelReadKeyOf(knight({ owner: 'other', pictureEffects: 'glow:yellow', opacity: 0.5 }))).toBe(
      modelReadKeyOf(lurker)
    );
  });

  it('is a copy of the model read once, its shapes shared and its materials its own, the plain one’s left as they were', async () => {
    const { layer, internals, reads, dressed } = layerReading(box);

    layer.set([knight(), lurker]);
    await vi.waitFor(() => expect(internals.loaded.size).toBe(2));

    expect(reads).toHaveBeenCalledTimes(1);
    const meshOf = (model: TableWorldModel) =>
      internals.loaded.get(modelReadKeyOf(model))!.gltf.scene.children[0] as Mesh<
        BoxGeometry,
        MeshStandardNodeMaterial
      >;
    const [plain, shown] = [meshOf(knight()), meshOf(lurker)];
    expect(shown.geometry).toBe(plain.geometry);
    expect([plain.material.colorNode, plain.material.transparent, plain.renderOrder]).toEqual([null, false, 0]);
    expect(shown.material.colorNode).not.toBeNull();
    expect(shown.material.transparent).toBe(true);
    expect(dressed).toEqual([plain.material, shown.material]);
    layer.dispose();
  });

  it('leaves none of what it is drawn with to a plain copy made of it', async () => {
    const { layer, internals } = layerReading(box);

    layer.set([lurker]);
    await vi.waitFor(() => expect(internals.loaded.get(modelReadKeyOf(lurker))).toBeTruthy());
    layer.set([lurker, knight()]);

    const plain = internals.loaded.get(modelReadKeyOf(knight()))!;
    expect(plain.effects).toBeUndefined();
    expect(plain.depths).toBeUndefined();
    const material = (plain.gltf.scene.children[0] as Mesh<BoxGeometry, MeshStandardNodeMaterial>).material;
    expect([material.colorNode, material.transparent]).toEqual([null, false]);
    layer.dispose();
  });

  it('stands as a copy of its own, drawn faded after the pictures standing up, where it lies said first, with no shadow of that', async () => {
    const { layer, internals } = layerReading(box);

    layer.set([knight({ owner: 'plain', foot: { x: 0, y: 0, z: 0 } }), lurker]);
    await vi.waitFor(() => expect(internals.stood.get('lurker')).toBeTruthy());

    const { drawn, depthFirst } = meshesUnder(internals.stood.get('lurker')!.root);
    expect([drawn.length, depthFirst.length]).toEqual([1, 1]);
    const [mesh, depth] = [drawn[0], depthFirst[0]];
    expect(depth.parent).toBe(mesh);
    expect(depth.geometry).toBe(mesh.geometry);
    expect((depth.material as MeshBasicNodeMaterial).colorWrite).toBe(false);
    expect([depth.castShadow, depth.receiveShadow]).toEqual([false, false]);
    expect(depth.renderOrder).toBeLessThan(mesh.renderOrder);
    expect(depth.renderOrder).toBeGreaterThan(STANDING_ORDER);
    expect(mesh.renderOrder).toBeLessThan(FIRST_LYING);
    const [herd] = [...internals.herds.values()];
    expect([herd.copies, herd.parts[0].renderOrder]).toEqual([1, 0]);
    expect(meshesUnder(herd.parts[0] as unknown as Group).depthFirst).toEqual([]);
    expect(layer.meshes).toBe(2);
    expect(layer.effectedCount).toBe(1);
    layer.dispose();
  });

  it('wears the same materials as it is thinned and made whole, where it may be at any moment', async () => {
    const { layer, internals } = layerReading(box);
    const followed = knight({ owner: 'followed', mayFade: true });
    const worn = () => meshesUnder(internals.stood.get('followed')!.root).drawn[0].material;
    const opacity = () => internals.stood.get('followed')!.effects!.written.opacity;

    layer.set([followed]);
    await vi.waitFor(() => expect(internals.stood.get('followed')).toBeTruthy());
    const [material, held] = [worn(), internals.loaded.size];
    expect(opacity()).toBe(1);
    for (const opaque of [0.3, 1, 0.3]) {
      layer.set([{ ...followed, opacity: opaque }]);
      expect([worn(), opacity(), internals.loaded.size]).toEqual([material, opaque, held]);
    }
    layer.dispose();
  });

  it('goes on as the same copy, its motion playing on, as only its effects or how opaque it is drawn change', async () => {
    const { layer, internals } = layerReading(box);
    const glowing = knight({ owner: 'shifting', pictureEffects: 'glow:yellow' });
    const stoodOf = () => internals.stood.get('shifting') as unknown as { root: Group; actor: unknown; key: string };

    layer.set([glowing]);
    await vi.waitFor(() => expect(internals.stood.get('shifting')).toBeTruthy());
    const first = stoodOf();
    const actor = first.actor;
    expect(meshesUnder(first.root).depthFirst).toHaveLength(0);

    const thinned = { ...glowing, opacity: 0.3 };
    layer.set([thinned]);
    const variant = internals.loaded.get(modelReadKeyOf(thinned))!.gltf.scene.children[0] as Mesh;
    const { drawn, depthFirst } = meshesUnder(stoodOf().root);
    expect([stoodOf(), stoodOf().actor, stoodOf().key]).toEqual([first, actor, modelReadKeyOf(thinned)]);
    expect(drawn[0].material).toBe(variant.material);
    expect(depthFirst).toHaveLength(1);
    expect(drawn[0].renderOrder).toBeGreaterThan(depthFirst[0].renderOrder);

    layer.set([{ ...glowing, pictureEffects: 'color:mono' }]);
    expect(stoodOf().actor).toBe(actor);
    expect(meshesUnder(stoodOf().root).depthFirst).toHaveLength(0);
    expect(meshesUnder(stoodOf().root).drawn[0].renderOrder).toBe(0);

    layer.set([{ ...glowing, pictureEffects: 'color:mono', cutFaces: '0:0' }]);
    expect(stoodOf().actor).not.toBe(actor);
    layer.dispose();
  });

  it('bends what says where it lies by the same bones, and blends it towards the same shapes', async () => {
    const { layer, internals } = layerReading(() => {
      const geometry = new BoxGeometry();
      const corners = geometry.getAttribute('position').count;
      geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(corners * 4), 4));
      const weights = new Float32Array(corners * 4);
      for (let corner = 0; corner < corners; corner++) weights[corner * 4] = 1;
      geometry.setAttribute('skinWeight', new BufferAttribute(weights, 4));
      geometry.morphAttributes['position'] = [geometry.getAttribute('position').clone()];
      const bone = new Bone();
      const body = new SkinnedMesh(geometry, new MeshStandardMaterial());
      body.add(bone);
      body.bind(new Skeleton([bone]));
      const scene = new Group();
      scene.add(body);
      return { scene, animations: [] };
    });
    const ghost = knight({ owner: 'ghost', pictureEffects: 'fade:ghost' });

    layer.set([ghost]);
    await vi.waitFor(() => expect(internals.stood.get('ghost')).toBeTruthy());

    const { drawn, depthFirst } = meshesUnder(internals.stood.get('ghost')!.root);
    const [body, depth] = [drawn[0] as SkinnedMesh, depthFirst[0] as SkinnedMesh];
    expect(depth).toBeInstanceOf(SkinnedMesh);
    expect(depth.skeleton).toBe(body.skeleton);
    expect(depth.bindMatrix.equals(body.bindMatrix)).toBe(true);
    expect(depth.morphTargetInfluences).toBe(body.morphTargetInfluences);
    layer.dispose();
  });

  describe('as they move it', () => {
    /** A piece's model of one mesh, read already, drawn with effects, which may move of itself as a reader who lets it does. */
    function moved(pictureEffects: string) {
      const layer = new ModelLayer(
        () => undefined,
        () => undefined,
        () => ({}) as WebGPURenderer
      );
      const model = knight({ pictureEffects });
      const body = new Mesh(new BufferGeometry());
      const scene = new Group();
      scene.add(body);
      (layer as unknown as { loaded: Map<string, unknown> }).loaded.set(modelReadKeyOf(model), {
        gltf: { scene, animations: [] },
        size: MADE.size,
        foot: new Vector3(),
        animated: false,
        made: [],
        ownGlow: false,
        parts: [{ mesh: body, within: new Matrix4() }],
        effects: new ModelEffectNodes({ code: pictureEffects, others: 1 }),
      });
      layer.setTurning(true);
      layer.set([model]);
      const stood = (layer as unknown as { stood: Map<string, { root: Group }> }).stood;
      const footAt = () => {
        const point = new Vector3(0, 0, 0).applyMatrix4(stood.get('knight')!.root.matrixWorld);
        return [point.x, point.y, point.z].map((value) => Math.round(value * 1000) / 1000 + 0);
      };
      return { layer, footAt };
    }

    it('lifts it off its foot as far as they lift its picture, by its box’s height, and asks for every frame', () => {
      const { layer, footAt } = moved('motion:hop');

      expect(layer.advance(350)).toBe(true);
      expect(footAt()).toEqual([100, 6, 200]);
      expect(layer.takeChanged()).toBe(true);
      layer.dispose();
    });

    it('asks for a frame now and then where the table is drawn lightly', () => {
      const { layer } = moved('motion:hop');
      layer.setPictureEffects('light');

      expect(layer.advance(350)).toBe('slowly');
      layer.dispose();
    });

    it('holds it in its still look for a reader who asks for less motion, a floating one still floating, and asks for no frame', () => {
      const { layer, footAt } = moved('motion:float');
      layer.advance(600);

      layer.setTurning(false);

      expect(layer.advance(1200)).toBe(false);
      expect(footAt()).toEqual([100, 6, 200]);
      layer.dispose();
    });

    it('asks for no frame for effects that hold still', () => {
      const { layer } = moved('color:tint/green glow:yellow');

      expect(layer.advance(350)).toBe(false);
      layer.dispose();
    });
  });
});
