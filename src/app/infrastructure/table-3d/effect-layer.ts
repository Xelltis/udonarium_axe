import {
  EFFECT_FRAME_BUDGET,
  type EffectBlend,
  type EffectFloorMark,
  type EffectFrame,
  type EffectGround,
  type EffectMote,
  type EffectRibbon,
} from '@axe/domain/effect/scene/effect-scene';
import {
  type BlendingParameters,
  LIES_MARK,
  MARK_LIFT_PX,
  MARK_SHAPE,
  markMaterial,
  MOTE_SHAPE,
  moteMaterial,
  nearerOf,
  ribbonMaterial,
  THINS_MARK,
  UNTURNED_FROM,
} from '@axe/infrastructure/table-3d/effect-materials';
import { ThingLayer } from '@axe/infrastructure/table-3d/things/thing-layer';
import { writtenAfresh } from '@axe/infrastructure/three-kit/written-afresh';
import { texture, uniform } from 'three/tsl';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  type Camera,
  Color,
  CustomBlending,
  DataTexture,
  DataUtils,
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  NormalBlending,
  type Object3D,
  OneFactor,
  PlaneGeometry,
  RedFormat,
  SrcAlphaFactor,
  Vector2,
  Vector3,
  ZeroFactor,
} from 'three/webgpu';

/** How many particles of each kind of blend the layer draws at most in a frame. */
const MAX_EFFECT_MOTES = EFFECT_FRAME_BUDGET.motes;
/** How many marks on the floor of each kind of blend it draws at most. */
const MAX_EFFECT_MARKS = EFFECT_FRAME_BUDGET.marks;

/** Particles draw after the pieces and the lying pictures, and under the weather. */
const MOTES_ORDER = 940;
/** Marks on the floor draw over the floor and its pictures, and under what stands on it. */
const MARKS_ORDER = 2.5;
/** How many times a mark is split each way, to follow the ground over it. */
const MARK_SEGMENTS = 16;
/** The heights of flat ground, which no mark is laid over. */
const NO_GROUND = new DataTexture(new Uint16Array([0]), 1, 1, RedFormat, HalfFloatType);

/** One mesh of bands, two points to each point along a band, and the buffers it is drawn from, written afresh each frame. */
interface RibbonBatch {
  readonly mesh: Mesh;
  readonly geometry: BufferGeometry;
  readonly spine: BufferAttribute;
  readonly flow: BufferAttribute;
  readonly tint: BufferAttribute;
  readonly core: BufferAttribute;
  readonly fray: BufferAttribute;
  readonly hub: BufferAttribute;
  readonly index: BufferAttribute;
}

/** How many points along their bands the bands of each kind of blend may have in a frame. */
const MAX_RIBBON_POINTS = EFFECT_FRAME_BUDGET.ribbonPoints;
/** Bands draw with the particles. */
const RIBBONS_ORDER = 941;

/** One instanced mesh of quads and the buffers it is drawn from, written afresh each frame. */
interface Batch {
  readonly mesh: Mesh;
  readonly geometry: InstancedBufferGeometry;
  readonly buffers: Record<string, InstancedBufferAttribute>;
}

/**
 * What the effects draw in the scene: their particles, each a quad turned to the eye or drawn out
 * along the way it flies, and their marks on the floor, each a quad lying on it, both in a batch of
 * light, added over what is behind it, and a batch of colour, laid over it. They are drawn among the
 * pieces and the walls, which hide them, and they hide nothing, writing no depth. Every batch is in the
 * scene from the start, drawing nothing while no effect plays, so the graphics card is readied for
 * them with the rest of the scene and never stops the table to be readied for one; or is out of it
 * while none plays, for whoever readies the card for them apart (see {@link leaveOutAtRest}).
 */
export class EffectLayer {
  readonly group = new Group();
  private readonly cameraRight = uniform(new Vector3(1, 0, 0));
  private readonly cameraUp = uniform(new Vector3(0, 1, 0));
  /** The heights of the ground the marks lie over, how far apart its samples are and how many, and whether there is any. */
  private readonly groundHeights = texture(NO_GROUND);
  private readonly groundStep = uniform(1);
  private readonly groundSize = uniform(new Vector2(1, 1));
  private readonly groundOn = uniform(0);
  /** Whether everything thins away as it comes close enough to the eye to fill the view, rather than only what is set to. */
  private readonly fromWithin = uniform(0);
  private readonly motes: Record<EffectBlend, Batch>;
  private readonly marks: Record<EffectBlend, Batch>;
  private readonly ribbons: Record<EffectBlend, RibbonBatch>;
  private readonly things = new ThingLayer(this.fromWithin, () => (this.changed = true));
  private readonly colour = new Color();
  private changed = false;
  private drawing = false;
  private outAtRest = false;

  /**
   * @param overPage Whether it is drawn on a canvas the page shows through, where light is to add to
   *   the page under it rather than cover it.
   */
  constructor(private readonly overPage = false) {
    this.motes = { light: this.moteBatch('light'), color: this.moteBatch('color') };
    this.marks = { light: this.markBatch('light'), color: this.markBatch('color') };
    this.ribbons = { light: this.ribbonBatch('light'), color: this.ribbonBatch('color') };
    this.group.add(this.things.group);
  }

  /** How many particles, marks and solid things are drawn now. */
  get shown(): number {
    return [this.motes.light, this.motes.color, this.marks.light, this.marks.color].reduce(
      (sum, batch) => sum + batch.geometry.instanceCount,
      this.things.shown
    );
  }

  /**
   * Keeps the batches out of the scene while no effect plays, so a scene is not kept from being drawn
   * while the card is readied for them, and answers them, for the card to be readied for each by whoever
   * draws the scene before an effect first plays.
   */
  leaveOutAtRest(): Object3D[] {
    this.outAtRest = true;
    this.group.visible = this.drawing;
    const batches: Object3D[] = [];
    this.group.traverse((part) => {
      if ((part as Mesh).isMesh) batches.push(part);
    });
    return batches;
  }

  /** Lays what the effects draw at a moment. */
  set(frame: EffectFrame): void {
    const empty = frame.motes.length + frame.floor.length + frame.ribbons.length + frame.things.length === 0;
    if (empty && !this.drawing) return;
    this.drawing = !empty;
    if (this.outAtRest) this.group.visible = this.drawing;
    for (const blend of ['light', 'color'] as const) {
      this.fillMotes(this.motes[blend], frame.motes, blend);
      this.fillMarks(this.marks[blend], frame.floor, blend);
      this.fillRibbons(this.ribbons[blend], frame.ribbons, blend);
    }
    this.things.set(frame.things);
    this.changed = true;
  }

  /**
   * Has everything drawn thin away as it comes close enough to the eye to fill the view, as what is
   * set to always does: for an eye standing among the effects, as one looking out of a piece does,
   * which an effect going off about it would otherwise cover with a flat sheet of its colour. An eye
   * over the table sees everything drawn whole.
   */
  seeFromWithin(within: boolean): void {
    const value = within ? 1 : 0;
    if (this.fromWithin.value === value) return;
    this.fromWithin.value = value;
    this.changed = true;
  }

  /** Whether anything was laid since this was last asked, which wants drawing. */
  takeChanged(): boolean {
    const changed = this.changed;
    this.changed = false;
    return changed;
  }

  /** Turns the particles to the eye of the camera drawing them, as each draw begins. */
  private face(camera: Camera): void {
    this.cameraRight.value.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    this.cameraUp.value.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  }

  /**
   * How a look of a blend is laid over what is drawn under it: light adds to it, colour covers it. Over
   * a canvas the page shows through, light adds its colour and leaves the canvas as see-through as it
   * was, so that the page under it is brightened rather than hidden.
   */
  private blendingOf(blend: EffectBlend): BlendingParameters {
    if (blend !== 'light') return { blending: NormalBlending };
    if (!this.overPage) return { blending: AdditiveBlending };
    return {
      blending: CustomBlending,
      blendSrc: SrcAlphaFactor,
      blendDst: OneFactor,
      blendSrcAlpha: ZeroFactor,
      blendDstAlpha: OneFactor,
    };
  }

  /** Lays the marks on the floor over the ground as it rises and falls, or flat with null. */
  setGround(ground: EffectGround | null): void {
    if (!ground) {
      this.groundOn.value = 0;
      return;
    }
    const halves = new Uint16Array(ground.heights.length);
    for (let index = 0; index < halves.length; index++) halves[index] = DataUtils.toHalfFloat(ground.heights[index]);
    const previous = this.groundHeights.value;
    const heights = new DataTexture(halves, ground.across, ground.down, RedFormat, HalfFloatType);
    heights.minFilter = LinearFilter;
    heights.magFilter = LinearFilter;
    heights.needsUpdate = true;
    this.groundHeights.value = heights;
    if (previous !== NO_GROUND) previous.dispose();
    this.groundStep.value = ground.stepPx;
    this.groundSize.value.set(ground.across, ground.down);
    this.groundOn.value = 1;
    this.changed = true;
  }

  /** Lets go of the shapes and materials the motes, marks and ribbons are drawn with, and of the ground heights they follow. */
  dispose(): void {
    for (const batch of [this.motes.light, this.motes.color, this.marks.light, this.marks.color]) {
      batch.geometry.dispose();
      (batch.mesh.material as MeshBasicNodeMaterial).dispose();
    }
    for (const batch of [this.ribbons.light, this.ribbons.color]) {
      batch.geometry.dispose();
      (batch.mesh.material as MeshBasicNodeMaterial).dispose();
    }
    this.things.dispose();
    if (this.groundHeights.value !== NO_GROUND) this.groundHeights.value.dispose();
  }

  private fillMotes(batch: Batch, motes: readonly EffectMote[], blend: EffectBlend): void {
    const { place, tint, motion, look, core, aside } = batch.buffers;
    let count = 0;
    for (const mote of motes) {
      if (mote.blend !== blend || count >= MAX_EFFECT_MOTES) continue;
      const at = count * 4;
      place.array[at] = mote.x;
      place.array[at + 1] = mote.z;
      place.array[at + 2] = mote.y;
      place.array[at + 3] = mote.size;
      this.colour.setStyle(mote.color);
      tint.array[at] = this.colour.r;
      tint.array[at + 1] = this.colour.g;
      tint.array[at + 2] = this.colour.b;
      tint.array[at + 3] = mote.alpha;
      motion.array[at] = mote.velocity?.x ?? 0;
      motion.array[at + 1] = mote.velocity?.z ?? 0;
      motion.array[at + 2] = mote.velocity?.y ?? 0;
      motion.array[at + 3] = mote.trail ?? 0;
      const shape = MOTE_SHAPE[mote.shape];
      look.array[at] = shape;
      // Turned within one round, as the shapes only take whole multiples of them: a graphics card
      // keeps too few figures to turn by a seed's worth. A shape that flows is told how far its
      // pattern has run as it is, which a round would cut short, and a crag what its spin holds.
      look.array[at + 1] = shape >= UNTURNED_FROM ? (mote.spin ?? 0) : withinRound(mote.spin ?? 0);
      look.array[at + 2] = withinRound(mote.variant ?? 0);
      look.array[at + 3] = nearerOf(mote);
      if (mote.core) {
        this.colour.setStyle(mote.core);
        core.array[at] = this.colour.r;
        core.array[at + 1] = this.colour.g;
        core.array[at + 2] = this.colour.b;
        core.array[at + 3] = 1;
      } else {
        core.array[at + 3] = 0;
      }
      aside.array[at] = mote.aside?.right ?? 0;
      aside.array[at + 1] = mote.aside?.up ?? 0;
      count++;
    }
    this.finish(batch, count);
  }

  private fillMarks(batch: Batch, marks: readonly EffectFloorMark[], blend: EffectBlend): void {
    const { place, tint, look } = batch.buffers;
    let count = 0;
    for (const mark of marks) {
      if (mark.blend !== blend || count >= MAX_EFFECT_MARKS) continue;
      const at = count * 4;
      place.array[at] = mark.x;
      place.array[at + 1] = mark.z + MARK_LIFT_PX;
      place.array[at + 2] = mark.y;
      place.array[at + 3] = mark.radius;
      this.colour.setStyle(mark.color);
      tint.array[at] = this.colour.r;
      tint.array[at + 1] = this.colour.g;
      tint.array[at + 2] = this.colour.b;
      tint.array[at + 3] = mark.alpha;
      look.array[at] = MARK_SHAPE[mark.shape];
      look.array[at + 1] = mark.width;
      look.array[at + 2] = mark.turn;
      look.array[at + 3] = mark.seed;
      count++;
    }
    this.finish(batch, count);
  }

  private finish(batch: Batch, count: number): void {
    batch.geometry.instanceCount = count;
    for (const buffer of Object.values(batch.buffers)) {
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(0, count * 4);
      buffer.needsUpdate = true;
    }
  }

  private batchOf(
    names: readonly string[],
    max: number,
    material: MeshBasicNodeMaterial,
    order: number,
    segments = 1
  ): Batch {
    const plane = new PlaneGeometry(1, 1, segments, segments);
    const geometry = new InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute('position', plane.getAttribute('position'));
    geometry.setAttribute('uv', plane.getAttribute('uv'));
    const buffers: Record<string, InstancedBufferAttribute> = {};
    for (const name of names) {
      const buffer = writtenAfresh(new InstancedBufferAttribute(new Float32Array(max * 4), 4));
      geometry.setAttribute(name, buffer);
      buffers[name] = buffer;
    }
    geometry.instanceCount = 0;
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.onBeforeRender = (_renderer, _scene, camera) => this.face(camera);
    this.group.add(mesh);
    return { mesh, geometry, buffers };
  }

  private fillRibbons(batch: RibbonBatch, ribbons: readonly EffectRibbon[], blend: EffectBlend): void {
    const { spine, flow, tint, core, fray, hub, index } = batch;
    let points = 0;
    let indices = 0;
    for (const ribbon of ribbons) {
      const count = ribbon.points.length;
      if (ribbon.blend !== blend || count < 2 || points + count > MAX_RIBBON_POINTS) continue;
      this.colour.setStyle(ribbon.color);
      const [r, g, b] = [this.colour.r, this.colour.g, this.colour.b];
      this.colour.setStyle(ribbon.core ?? ribbon.color);
      const [cr, cg, cb] = [this.colour.r, this.colour.g, this.colour.b];
      const torn = ribbon.torn ?? 0;
      const lies = ribbon.lies;
      const frays = lies !== undefined || typeof torn !== 'number' || torn > 0 || (ribbon.soft ?? 0) > 0;
      const widest = frays ? widestOf(ribbon) : 1;
      const half = ribbon.about && !lies ? HALF_MARK[ribbon.half ?? 'whole'] : 0;
      let run = -(ribbon.flowed ?? 0);
      for (let at = 0; at < count; at++) {
        const point = ribbon.points[at];
        const before = ribbon.points[Math.max(0, at - 1)];
        const after = ribbon.points[Math.min(count - 1, at + 1)];
        const width = typeof ribbon.widths === 'number' ? ribbon.widths : (ribbon.widths[at] ?? 0);
        const alpha = ribbon.alpha * (ribbon.alphas?.[at] ?? 1);
        if (frays && at > 0) run += Math.hypot(point.x - before.x, point.y - before.y, point.z - before.z) / widest;
        const about = lies ? (lies[at] ?? lies[lies.length - 1]) : half !== 0 ? (ribbon.about?.[at] ?? point) : point;
        for (const side of [-1, 1]) {
          const vertex = (points + at) * 2 + (side > 0 ? 1 : 0);
          const at4 = vertex * 4;
          spine.array[at4] = point.x;
          spine.array[at4 + 1] = point.z;
          spine.array[at4 + 2] = point.y;
          spine.array[at4 + 3] = width;
          flow.array[at4] = after.x - before.x;
          flow.array[at4 + 1] = after.z - before.z;
          flow.array[at4 + 2] = after.y - before.y;
          flow.array[at4 + 3] = side;
          tint.array[at4] = r;
          tint.array[at4 + 1] = g;
          tint.array[at4 + 2] = b;
          tint.array[at4 + 3] = alpha;
          core.array[at4] = cr;
          core.array[at4 + 1] = cg;
          core.array[at4 + 2] = cb;
          core.array[at4 + 3] = ribbon.core ? 1 : 0;
          fray.array[at4] = frays ? run : 0;
          fray.array[at4 + 1] = typeof torn === 'number' ? torn : (torn[at] ?? 0);
          fray.array[at4 + 2] = ribbon.soft ?? 0;
          fray.array[at4 + 3] = lies ? 1 - (ribbon.white ?? 1) : (ribbon.leans ?? 0);
          hub.array[at4] = about.x;
          hub.array[at4 + 1] = about.z;
          hub.array[at4 + 2] = about.y;
          hub.array[at4 + 3] = half + (ribbon.thins ? THINS_MARK : 0) + (lies ? LIES_MARK : 0);
        }
        if (at < count - 1) {
          const a = (points + at) * 2;
          index.array.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], indices);
          indices += 6;
        }
      }
      points += count;
    }
    for (const attribute of [spine, flow, tint, core, fray, hub]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, points * 2 * 4);
      attribute.needsUpdate = true;
    }
    index.clearUpdateRanges();
    index.addUpdateRange(0, indices);
    index.needsUpdate = true;
    batch.geometry.setDrawRange(0, indices);
    batch.mesh.visible = indices > 0;
  }

  /** The mesh of the bands of a blend and the buffers it is drawn from, written afresh each frame. */
  private ribbonBatch(blend: EffectBlend): RibbonBatch {
    const geometry = new BufferGeometry();
    const vertices = MAX_RIBBON_POINTS * 2;
    const made = (name: string) => {
      const buffer = writtenAfresh(new BufferAttribute(new Float32Array(vertices * 4), 4));
      geometry.setAttribute(name, buffer);
      return buffer;
    };
    // The geometry wants a position to count its points by; where each is drawn comes of the spine.
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices * 3), 3));
    const spine = made('spine');
    const flow = made('flow');
    const tint = made('tint');
    const core = made('core');
    const fray = made('fray');
    const hub = made('hub');
    const index = writtenAfresh(new BufferAttribute(new Uint32Array((MAX_RIBBON_POINTS - 1) * 6), 1));
    geometry.setIndex(index);
    geometry.setDrawRange(0, 0);

    const material = ribbonMaterial(this.fromWithin, this.blendingOf(blend));
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = RIBBONS_ORDER;
    mesh.visible = false;
    this.group.add(mesh);
    return { mesh, geometry, spine, flow, tint, core, fray, hub, index };
  }

  /** The particles of a blend, in a batch of their own. */
  private moteBatch(blend: EffectBlend): Batch {
    const eye = { right: this.cameraRight, up: this.cameraUp, fromWithin: this.fromWithin };
    const material = moteMaterial(blend, eye, this.blendingOf(blend));
    return this.batchOf(['place', 'tint', 'motion', 'look', 'core', 'aside'], MAX_EFFECT_MOTES, material, MOTES_ORDER);
  }

  /** The marks of a blend on the floor, in a batch of their own. */
  private markBatch(blend: EffectBlend): Batch {
    const ground = { heights: this.groundHeights, step: this.groundStep, size: this.groundSize, on: this.groundOn };
    const material = markMaterial(ground, this.blendingOf(blend));
    return this.batchOf(['place', 'tint', 'look'], MAX_EFFECT_MARKS, material, MARKS_ORDER, MARK_SEGMENTS);
  }
}

/** What a band drawn by halves is told to the shader by: the half before what it winds about, the half behind it, or all of it. */
const HALF_MARK = { near: 1, far: -1, whole: 0 } as const;

/** How wide a band is at its widest, in table pixels, and never less than one: what its pattern is measured in. */
function widestOf(ribbon: EffectRibbon): number {
  const widest = typeof ribbon.widths === 'number' ? ribbon.widths : Math.max(0, ...ribbon.widths);
  return Math.max(widest, 1);
}

/** An angle taken within one round, from 0 to two pi. */
function withinRound(angle: number): number {
  const round = Math.PI * 2;
  return ((angle % round) + round) % round;
}
