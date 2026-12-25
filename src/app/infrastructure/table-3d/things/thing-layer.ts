import { EFFECT_FRAME_BUDGET, type EffectThing } from '@axe/domain/effect/scene/effect-scene';
import {
  boardGhostMaterial,
  boardMaterial,
  ghostMaterial,
  outlineMaterial,
  thingMaterial,
} from '@axe/infrastructure/table-3d/things/thing-materials';
import { boardShape, ThingPictures } from '@axe/infrastructure/table-3d/things/thing-pictures';
import { type BuiltShape, thingShape } from '@axe/infrastructure/table-3d/things/thing-shapes';
import { writtenAfresh } from '@axe/infrastructure/three-kit/written-afresh';
import {
  type BufferGeometry,
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  type MeshBasicNodeMaterial,
  type Texture,
  type UniformNode,
} from 'three/webgpu';

/** The things draw after the pieces and before the particles, their after-images under them and their outlines round them. */
const GHOSTS_ORDER = 936;
const THINGS_ORDER = 937;
const OUTLINES_ORDER = 938;
/** How many things of one shape are made room for at first; as many again each time that is not enough. */
const ROOM = 16;
/** How many boards cut to pictures are kept ready at the most, those not thrown for longest let go of first. */
const MOST_BOARDS = 12;

/** The things of one shape drawn alike, and the buffers that place them, written afresh each frame. */
interface Batch {
  readonly geometry: InstancedBufferGeometry;
  readonly meshes: readonly Mesh[];
  buffers: Record<'at' | 'heading' | 'facing' | 'dye', InstancedBufferAttribute>;
  room: number;
}

/** What draws one shape: the things themselves and their after-images, and what is its own to let go of. */
interface Shaped {
  readonly shape: BufferGeometry;
  readonly solid: Batch;
  readonly ghost: Batch;
  readonly own: readonly MeshBasicNodeMaterial[];
  /** Where its picture is from, for a board cut to one. */
  readonly url?: string;
}

/**
 * The solid things effects throw, drawn in the scene: each shape made the first time it is thrown,
 * and drawn as many at a time as there are of it. One shape and one blank board stand ready from the
 * start, drawing nothing, so the graphics card is readied for the materials with the rest of the scene.
 * A board cut to a picture is drawn from when its picture has come, and as a card where that cannot be had.
 */
export class ThingLayer {
  readonly group = new Group();
  private readonly shapes = new Map<string, Shaped>();
  private readonly materials: Record<'solid' | 'outline' | 'ghost', MeshBasicNodeMaterial>;
  private readonly pictures: ThingPictures;
  private readonly colour = new Color();
  private things: readonly EffectThing[] = [];

  /** @param redrawn Told when what is laid is to be drawn again of itself, as a picture has come. */
  constructor(
    private readonly fromWithin: UniformNode<'float'>,
    redrawn: () => void
  ) {
    this.materials = {
      solid: thingMaterial(fromWithin),
      outline: outlineMaterial(fromWithin),
      ghost: ghostMaterial(fromWithin),
    };
    this.pictures = new ThingPictures(() => {
      this.lay();
      redrawn();
    });
    this.builtOf('link');
    this.boardOf('', this.pictures.blank, 0, 1);
  }

  /** How many things are drawn now, their after-images among them. */
  get shown(): number {
    let shown = 0;
    for (const { solid, ghost } of this.shapes.values()) {
      shown += solid.geometry.instanceCount + ghost.geometry.instanceCount;
    }
    return shown;
  }

  /** Lays the things there are at a moment. */
  set(things: readonly EffectThing[]): void {
    if (things.length === 0 && this.things.length === 0) return;
    this.things = things;
    this.lay();
  }

  /** Lets go of the shapes, the pictures and the materials. */
  dispose(): void {
    for (const key of [...this.shapes.keys()]) this.drop(key);
    for (const material of Object.values(this.materials)) material.dispose();
    this.pictures.dispose();
  }

  private lay(): void {
    const byShape = new Map<string, EffectThing[]>();
    for (const thing of this.things) {
      const key = this.readied(thing);
      if (key === null) continue;
      const same = byShape.get(key);
      if (same) same.push(thing);
      else byShape.set(key, [thing]);
    }
    for (const [key, { solid, ghost }] of this.shapes) {
      const alike = byShape.get(key) ?? [];
      this.fill(
        solid,
        alike.filter((thing) => !thing.ghost)
      );
      this.fill(
        ghost,
        alike.filter((thing) => thing.ghost)
      );
    }
    this.dropOld(byShape);
  }

  /** The name of the shape a thing is drawn as, made ready to be drawn, or null for one whose picture is still on its way. */
  private readied({ shape, picture }: EffectThing): string | null {
    if (shape !== 'picture') return this.builtOf(shape);
    if (!picture) return this.builtOf('card');
    const got = this.pictures.of(picture.url);
    if (got === null) return null;
    if (got === 'failed') return this.builtOf('card');
    const key = `${picture.url}|${picture.turn}`;
    const kept = this.shapes.get(key);
    if (kept) {
      // Put behind the rest, as the one thrown last.
      this.shapes.delete(key);
      this.shapes.set(key, kept);
      return key;
    }
    this.boardOf(key, got.picture, picture.turn, got.broad, picture.url);
    return key;
  }

  /** Makes a board cut to a picture ready to be drawn, under the name given. */
  private boardOf(key: string, picture: Texture, turn: number, broad: number, url?: string): void {
    const solid = boardMaterial(this.fromWithin, picture);
    const ghost = boardGhostMaterial(this.fromWithin, picture);
    const shape = boardShape(turn, broad);
    this.shapes.set(key, {
      shape,
      solid: this.batchOf(shape, [[solid, THINGS_ORDER]]),
      ghost: this.batchOf(shape, [[ghost, GHOSTS_ORDER]]),
      own: [solid, ghost],
      ...(url === undefined ? {} : { url }),
    });
  }

  private builtOf(name: BuiltShape): string {
    if (this.shapes.has(name)) return name;
    const shape = thingShape(name);
    this.shapes.set(name, {
      shape,
      solid: this.batchOf(shape, [
        [this.materials.solid, THINGS_ORDER],
        [this.materials.outline, OUTLINES_ORDER],
      ]),
      ghost: this.batchOf(shape, [[this.materials.ghost, GHOSTS_ORDER]]),
      own: [],
    });
    return name;
  }

  /** Lets go of the boards not thrown for longest, past as many as are kept. */
  private dropOld(thrown: ReadonlyMap<string, unknown>): void {
    const boards = [...this.shapes].filter(([, { url }]) => url !== undefined).map(([key]) => key);
    for (const key of boards.slice(0, Math.max(0, boards.length - MOST_BOARDS))) if (!thrown.has(key)) this.drop(key);
  }

  private drop(key: string): void {
    const shaped = this.shapes.get(key);
    if (!shaped) return;
    this.shapes.delete(key);
    const { shape, solid, ghost, own, url } = shaped;
    this.group.remove(...solid.meshes, ...ghost.meshes);
    for (const one of [shape, solid.geometry, ghost.geometry, ...own]) one.dispose();
    if (url !== undefined && ![...this.shapes.values()].some((kept) => kept.url === url)) this.pictures.drop(url);
  }

  private batchOf(shape: BufferGeometry, looks: readonly (readonly [MeshBasicNodeMaterial, number])[]): Batch {
    const geometry = new InstancedBufferGeometry();
    for (const [name, corners] of Object.entries(shape.attributes)) geometry.setAttribute(name, corners);
    geometry.setIndex(shape.index);
    geometry.instanceCount = 0;
    const meshes = looks.map(([material, order]) => {
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.group.add(mesh);
      return mesh;
    });
    return { geometry, meshes, buffers: this.roomFor(geometry, ROOM), room: ROOM };
  }

  private roomFor(geometry: InstancedBufferGeometry, room: number): Batch['buffers'] {
    const made = (name: string, numbers: number) => {
      const buffer = writtenAfresh(new InstancedBufferAttribute(new Float32Array(room * numbers), numbers));
      geometry.setAttribute(name, buffer);
      return buffer;
    };
    return { at: made('at', 4), heading: made('heading', 4), facing: made('facing', 4), dye: made('dye', 3) };
  }

  private fill(batch: Batch, things: readonly EffectThing[]): void {
    const count = Math.min(things.length, EFFECT_FRAME_BUDGET.things);
    if (count === 0 && batch.geometry.instanceCount === 0) return;
    if (count > batch.room) {
      while (batch.room < count) batch.room *= 2;
      batch.buffers = this.roomFor(batch.geometry, batch.room);
    }
    const { at, heading, facing, dye } = batch.buffers;
    for (let nth = 0; nth < count; nth++) {
      const { x, y, z, size, way, face, color, alpha, alight } = things[nth];
      at.setXYZW(nth, x, z, y, size);
      heading.setXYZW(nth, way.x, way.z, way.y, alpha);
      facing.setXYZW(nth, face.x, face.z, face.y, alight ?? 0);
      this.colour.setStyle(color);
      dye.setXYZ(nth, this.colour.r, this.colour.g, this.colour.b);
    }
    batch.geometry.instanceCount = count;
    for (const buffer of [at, heading, facing, dye]) {
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(0, count * buffer.itemSize);
      buffer.needsUpdate = true;
    }
  }
}
