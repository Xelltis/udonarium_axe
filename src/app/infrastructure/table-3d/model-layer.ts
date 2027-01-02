import { isAppModelTold } from '@axe/core/storage/bundled-models';
import { sameList } from '@axe/core/util/same-list';
import { partFacesOf } from '@axe/domain/character/part-look';
import { materialLookIn, MODEL_AS_MADE, type ModelLook } from '@axe/domain/tabletop/model-look';
import { actHolds, samePose } from '@axe/domain/tabletop/model-motion-poses';
import { lookOf, motionsOf } from '@axe/domain/tabletop/piece-model-setup';
import type { WaterSpout } from '@axe/domain/tabletop/water/water-falls';
import type { LowWalls } from '@axe/domain/tabletop/world/near-walls';
import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import { CopiesMesh, type SpareMeshes } from '@axe/infrastructure/table-3d/copies-mesh';
import { DOOR_OPENS_MS, DoorsMoving } from '@axe/infrastructure/table-3d/door-opening';
import {
  flameOf,
  type FlamePart,
  flamePlacedAt,
  type FlamePlacement,
  flamePlacementOf,
  flameTurnTo,
} from '@axe/infrastructure/table-3d/flame-placement';
import { type ActorPace, ModelActor, posedPlacement } from '@axe/infrastructure/table-3d/model-actor';
import { ModelEffectNodes, type ModelShown, modelShownOf } from '@axe/infrastructure/table-3d/model-effect-nodes';
import {
  drawnPicturesOf,
  type MadeMaterial,
  type ModelDetail,
  type ModelSceneMaterial,
  putOutMaterial,
  sceneMaterialFor,
  wearPictureEffects,
} from '@axe/infrastructure/table-3d/model-materials';
import {
  effectMotionOf,
  placedPartsOf,
  placementPartsOf,
  spinPlacedAt,
  type SpinPlacement,
  spoutsOf,
  towardOf,
} from '@axe/infrastructure/table-3d/model-placement';
import {
  baseKeyOf,
  disposeMaterialsOf,
  letGoOfDepths,
  letGoOfWhole,
  type LoadedModel,
  madeOf,
  type MadeOfMesh,
  materialIndexIn,
  measured,
  measuredAs,
  modelBaseKeyOf,
  modelReadKeyOf,
  type ModelSource,
  moonlitFor,
  motionsOfModel,
  motionsReadOf,
  shownWith,
} from '@axe/infrastructure/table-3d/model-read';
import type { PictureGlowDetail } from '@axe/infrastructure/table-3d/picture-effect-nodes';
import { FIRST_LYING, STANDING_ORDER } from '@axe/infrastructure/table-3d/sprite-layer';
import { SunkWalls } from '@axe/infrastructure/table-3d/sunk-walls';
import { UnusedSince } from '@axe/infrastructure/table-3d/unused-since';
import type { DarknessTaking } from '@axe/infrastructure/table-3d/veil';
import { isWallKit, type WallStand, wallStandsOf } from '@axe/infrastructure/table-3d/wall-placement';
import { WallSinking } from '@axe/infrastructure/table-3d/wall-sinking';
import { forgetDrawn } from '@axe/infrastructure/three-kit/dispose';
import { HeldModelReader } from '@axe/infrastructure/three-kit/held-model-reader';
import { cutGeometry, meshesOf, releaseCutShapes } from '@axe/infrastructure/three-kit/model-faces';
import { bringDownReadPictures, releaseReadPictures } from '@axe/infrastructure/three-kit/read-pictures';
import type { VrmRig } from '@axe/infrastructure/three-kit/vrm-rig';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import {
  type AnimationClip,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  type Object3D,
  SkinnedMesh,
  type Texture,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';

/** How a model takes the light and the darkness of the table. */
type ModelTaking = Extract<DarknessTaking, 'lit' | 'lamps' | 'source'>;

/**
 * Every copy of a model that plays no motion, drawn together: one instanced mesh for each of its meshes,
 * each as large as the copies of that mesh it may draw, which for a building's parts is many to a copy.
 */
interface Herd {
  readonly parts: readonly InstancedMesh[];
  readonly capacities: readonly number[];
  copies: number;
  /**
   * The copies of its parts that turn, each with which of its part's copies it is, kept to turn them
   * as time goes without working out again where their models stand; left out where none turns.
   */
  turning?: readonly { readonly index: number; readonly spin: SpinPlacement }[];
  /**
   * The flames of its copies, each with which of its part's copies it is, turned to the eye and swayed as time goes;
   * left out where none burns.
   */
  flames?: readonly { readonly index: number; readonly flame: FlamePlacement }[];
  /** For the copies of a joined wall: where each of their parts stands, and what draws those sunk into the floor. */
  walls?: { readonly stands: readonly (readonly WallStand[])[]; readonly sunk: SunkWalls };
  /** What it was last laid from; left out while it draws nothing. */
  laidFrom?: { readonly loaded: LoadedModel; readonly flock: readonly TableWorldModel[]; readonly turns: boolean };
}

/** The copies of one model laid to be drawn together in a herd, and whether they throw shadows. */
interface Flock {
  /** What the model read they are copies of is kept by (see `modelReadKeyOf`). */
  readonly key: string;
  readonly shadowless: boolean;
  readonly models: TableWorldModel[];
}

/** What the key of a herd of copies that throw no shadow is told from the key of the model by. */
const SHADOWLESS_HERD = '#shadowless';

interface StoodModel {
  readonly owner: string;
  /** What the model read it is a copy of is kept by (see `modelReadKeyOf`), which a change of its look alone moves on. */
  key: string;
  /** The faces the copy leaves out, as written on what it was laid for. */
  readonly cut: string;
  /** Whether its meshes throw no shadow, as written on what it was laid for. */
  readonly shadowless: boolean;
  readonly root: Group;
  /** What plays its motions, moves its face, and says where a hand moves the whole of it. */
  readonly actor: ModelActor;
  /** Its meshes that are flames, each with how it burns and where it stands within the model. */
  readonly flames: readonly { readonly mesh: Mesh; readonly flame: FlamePart; readonly within: Matrix4 }[];
  /** Where it is placed for its piece, before a hand moves it. */
  readonly placed: Matrix4;
  /**
   * The frame it is placed in, before it is scaled as it was made (see `placementPartsOf`), which the effects on its
   * piece's picture move it in.
   */
  readonly frame: Matrix4;
  /** Its piece's foot in the scene, which a hand moves it about. */
  readonly foot: Vector3;
  /** The way across the floor to the other in its act, or the way it faces, of unit length in the scene. */
  readonly toward: Vector3;
  /** How wide its piece is, in table pixels, which a hand moves it by. */
  widthPx: number;
  /** How tall the box it is fitted inside is, in table pixels, which the effects on its piece's picture lift it by. */
  heightPx: number;
  /** How fast it wanted drawing when it was last moved on. */
  pace: ActorPace;
  /** What it is drawn with of the effects on its piece's picture, written as it is placed; null for none. */
  effects: ModelEffectNodes | null;
}

/**
 * Where a model drawn less than whole comes in the order things are drawn: once the pictures standing
 * up are drawn, so those behind it show through it, and before those lying on a face; first where
 * each of its points lies, then its colours where they lie nearest.
 */
const FADED_DEPTH_ORDER = STANDING_ORDER + (FIRST_LYING - STANDING_ORDER) / 3;
const FADED_ORDER = STANDING_ORDER + ((FIRST_LYING - STANDING_ORDER) * 2) / 3;

/** What marks a mesh drawn only to say where a model drawn less than whole lies, among the model's own. */
const DEPTH_FIRST = 'depthFirst';

/**
 * How long a model read but no longer laid on the table is kept, in milliseconds, before what it
 * holds is let go of: long enough that a piece the fog hides and shows again, or a table gone to and
 * come back from, is drawn again at once.
 */
export const UNUSED_MODEL_KEEP_MS = 120_000;

/** How often the flames of the models are drawn anew, in milliseconds: as often as a drawn fire flickers, not every frame. */
export const FLAME_FRAME_MS = 66;

/**
 * The pieces and blocks drawn as 3D models: each a binary glTF file read from bytes held here, its materials made over
 * to be lit and veiled as the rest of the scene is, as its piece has them drawn (see `sceneMaterialFor`), stood with
 * its foot at the piece's, fitted inside the piece's box, and turned as the piece is. A piece's model walks while its
 * piece is moved, acts what its piece is asked to act, and otherwise stands in its idle, blinking and breathing with
 * the shapes it has (see `ModelActor`); one with no motion of its own for any of these is moved whole, as a figure in
 * the hand, and is drawn with the copies of its model while it only stands. A standing motion is drawn a frame now and
 * then, and held in its first pose where standing motions are not played, so that table is not drawn again while
 * nothing else moves. A part its model says turns, as the sails of a windmill do, is turned to where it stands at each
 * moment drawn, where the copies of the model are drawn together and things may move; it throws no shadow, as the
 * shadows are not drawn again as it turns. Nothing a model names outside its own bytes is ever fetched, and one that
 * draws more triangles than a model may, or cannot be read, is left drawn as its picture. The decoders for compressed
 * meshes and textures are fetched, from the app's own assets, only once a model that needs them comes. The pixels its
 * pictures were read into are let go of once the graphics card holds them, and a model laid on the table no longer is
 * let go of altogether once it has gone unused for `UNUSED_MODEL_KEEP_MS`, to be read again if it is laid again.
 *
 * A piece's model is drawn with the effects laid on its piece's picture as the picture would be: its
 * copy wears materials of its own, coloured, glowing and faded as the effects are at each moment (see
 * `ModelEffectNodes`), and it is moved whole as they move the picture, about its foot. One drawn less
 * than whole, as a piece in stealth is, is drawn see-through, only what of it lies nearest the eye
 * coloured, so its own far side does not show through it. Such a model stands as a copy of its own.
 */
export class ModelLayer {
  readonly group = new Group();
  private readonly reader: HeldModelReader;
  private readonly loaded = new Map<string, LoadedModel | null>();
  /** Where the bytes of each model read or being read are, by the key it is kept by (see `modelReadKeyOf`). */
  private readonly readUrls = new Map<string, string>();
  private readonly loading = new Set<string>();
  /** When each model read but no longer laid stopped being laid, by its URL. */
  private readonly unused = new UnusedSince(UNUSED_MODEL_KEEP_MS);
  private sweepTimer: ReturnType<typeof setTimeout> | null = null;
  private sweepDueAt = 0;
  private stood = new Map<string, StoodModel>();
  private readonly herds = new Map<string, Herd>();
  private laid: readonly TableWorldModel[] = [];
  private changed = false;
  /** The moment the models were last moved on to, in milliseconds; none before the first. */
  private movedToMs: number | null = null;
  /** Whether a model standing still plays the motion it stands in and moves its face. */
  private standing = true;
  /** The acts played through by a hand moving a copy alone, by piece, after which the copy is drawn with the others again. */
  private readonly actsOver = new Map<string, string>();
  private readonly posedPlace = new Matrix4();
  /** The spouts last told of, as one text, so that the same spouts are not told of twice. */
  private toldSpouts = '[]';
  /**
   * Whether anything of a model moves of itself, the parts made to turn and the motions of the pieces'
   * models: not for a reader who asks for less motion, for whom each stands as it was made, or as its
   * act leaves it.
   */
  private turns = false;
  /** The moment the turning parts were last turned to, in milliseconds, which a herd laid again is turned to as well. */
  private turnedToMs = 0;
  private readonly turnedPlace = new Matrix4();
  /** The moment the flames were last swayed to, in milliseconds, at which one laid again is drawn as well. */
  private burntToMs = 0;
  /** How a flame is turned to the eye the scene is seen by. */
  private readonly flameTurn = new Matrix4();
  private readonly flamePlace = new Matrix4();
  /** Whether the layer has been let go of, after which a model still being read is let go of as it comes. */
  private disposed = false;
  /** How much of what the models' materials were made of is drawn. */
  private detail: ModelDetail = 'full';
  private picturePx = Infinity;
  /** Which reading of the models this is: one more each time all read are let go of, so one read for an earlier is told. */
  private reading = 0;
  /** How fast the models moved by the effects on their pieces' pictures want drawing: every frame, or now and then. */
  private effectPace: Exclude<ActorPace, 'still'> = 'fast';
  private readonly effectPlace = new Matrix4();
  /** How far the walls near the eye have sunk into the floor. */
  private readonly sinking = new WallSinking();
  /** How far the doors near the eye that a piece in a hand stands behind have sunk into the floor. */
  private readonly opening = new WallSinking();
  /** How far the doors have opened, each on its way open or shut. */
  private readonly doors = new DoorsMoving();
  /** The copies of each model drawn together, as they were last laid, by the herd they are drawn in. */
  private flocks = new Map<string, Flock>();

  /** Whether what draws no copy of anything now is drawn all the same, for the card to be readied for it. */
  readonly spares: SpareMeshes = { areDrawn: true };

  constructor(
    private readonly dress: (material: ModelSceneMaterial, moonlit: boolean, taking: ModelTaking) => void,
    private readonly arrived: () => void,
    private readonly renderer: () => WebGPURenderer,
    private readonly spoutsMoved: (spouts: readonly WaterSpout[]) => void = () => undefined,
    private readonly doorsMoved: () => void = () => undefined
  ) {
    this.reader = new HeldModelReader(() => this.renderer());
  }

  /** How many models are read and stood. */
  get shown(): number {
    let copies = this.stood.size;
    for (const herd of this.herds.values()) copies += herd.copies;
    return copies;
  }

  /**
   * How many meshes the models are drawn with, each instanced mesh counted once however many copies it
   * draws, and none drawn only to say where a model drawn less than whole lies.
   */
  get meshes(): number {
    let meshes = 0;
    for (const herd of this.herds.values()) meshes += herd.copies > 0 ? herd.parts.length : 0;
    for (const stood of this.stood.values())
      stood.root.traverse((object) => (meshes += object instanceof Mesh && !object.userData[DEPTH_FIRST] ? 1 : 0));
    return meshes;
  }

  /** How many pieces' models are drawn with effects laid on their pictures. */
  get effectedCount(): number {
    let count = 0;
    for (const stood of this.stood.values()) count += (stood.effects?.effects.length ?? 0) > 0 ? 1 : 0;
    return count;
  }

  /**
   * Has the models the effects on their pieces' pictures move drawn as a quality of the table asks:
   * with every frame, or thirty times a second where the table is drawn lightly.
   */
  setPictureEffects(detail: PictureGlowDetail): void {
    this.effectPace = detail === 'light' ? 'slow' : 'fast';
  }

  /** Whether the model laid for a piece or block has been read, and so is drawn. */
  draws(owner: string): boolean {
    const model = this.laid.find((one) => one.owner === owner);
    return model !== undefined && !!this.loaded.get(modelReadKeyOf(model));
  }

  /** Whether any model is still being read. */
  get isLoading(): boolean {
    return this.loading.size > 0;
  }

  /**
   * Sets how much of what the models' materials were made of is drawn, and the longest side their pictures
   * are drawn at. Every model read is let go of and read afresh where either changes, as the pictures a model
   * is not drawn with are let go of once it is read, and one sent to the card stays as large as it was sent.
   */
  setDetail(detail: ModelDetail, picturePx = Infinity): void {
    if (detail === this.detail && picturePx === this.picturePx) return;
    this.detail = detail;
    this.picturePx = picturePx;
    this.letGoOfAll();
    this.lay();
  }

  /** The pieces and blocks drawn as models now, which a frame of their shadows follows. */
  set(models: readonly TableWorldModel[]): void {
    if (models === this.laid) return;
    this.laid = models;
    this.doors.set(models);
    this.lay();
  }

  /**
   * Draws the joined walls that stand between the eye and the pieces low, and the doors among them a
   * piece in a hand stands behind, sinking them a moment at a time; none with null.
   */
  setLowWalls(low: LowWalls | null): void {
    this.sinking.set(low);
    this.opening.set(low?.doors ? { grid: low.grid, cells: low.doors } : null);
  }

  /** Whether any wall has sunk any of the way into the floor. */
  get hasSunk(): boolean {
    return !this.sinking.level || !this.opening.level;
  }

  /** The name of the motion the model of a piece plays now, or null where it plays none or stands in no copy of its own. */
  motionOf(owner: string): string | null {
    return this.stood.get(owner)?.actor.motion ?? null;
  }

  /**
   * Moves the models on to a moment, in milliseconds: their motions, their faces and what a hand
   * moves of them, what the effects on their pieces' pictures do to them, and the parts made to turn
   * to where they stand at it. Answers whether any model is walking, acting or moved by its effects,
   * or `'slowly'` where models only stand in their motions, parts only turn or the table is drawn
   * lightly, which a frame every so often draws well enough.
   */
  advance(timeMs: number): boolean | 'slowly' {
    this.movedToMs = timeMs;
    const moment = this.moment();
    let fastest: ActorPace = 'still';
    let through = false;
    for (const stood of this.stood.values()) {
      const before = stood.pace;
      const posed = stood.actor.pose;
      const acted = stood.actor.advance(moment);
      const effected = this.turns && stood.effects?.moves === true;
      if (effected || !samePose(stood.actor.pose, posed)) this.place(stood);
      stood.pace = effected ? fasterOf(acted, this.effectPace) : acted;
      if (stood.pace !== 'still' || before !== 'still') this.changed = true;
      if (stood.pace === 'fast' || (stood.pace === 'slow' && fastest === 'still')) fastest = stood.pace;
      const over = stood.actor.finishedAct;
      if (over && this.actsOver.get(stood.owner) !== over.key) {
        this.actsOver.set(stood.owner, over.key);
        through = true;
      }
    }
    if (through) this.lay();
    const turning = this.turns && this.turnHerdsTo(timeMs);
    const sinking = [this.sinking, this.opening].map((each) => each.advance(timeMs, this.turns)).includes(true);
    if (sinking) {
      for (const herd of this.herds.values()) if (herd.walls) this.placeWalls(herd, herd.walls);
      this.changed = true;
    }
    const opened = this.openDoors(timeMs);
    if (fastest === 'fast' || sinking || opened) return true;
    return fastest === 'slow' || turning ? 'slowly' : false;
  }

  /** Moves the doors that are on their way on to a moment, in milliseconds; answers whether any moved. */
  private openDoors(timeMs: number): boolean {
    const takesMs = (owner: string) => {
      const model = this.laid.find((one) => one.owner === owner);
      return (model && this.loaded.get(modelReadKeyOf(model))?.opensMs) ?? DOOR_OPENS_MS;
    };
    const moved = this.doors.advance(timeMs, this.turns, takesMs);
    if (moved.size < 1) return false;
    for (const [herdKey, flock] of this.flocks) {
      const loaded = flock.models.some(({ owner }) => moved.has(owner)) && this.loaded.get(flock.key);
      if (loaded) this.herd(herdKey, loaded, flock);
    }
    for (const model of this.laid) {
      const loaded = moved.has(model.owner) && this.stood.has(model.owner) && this.loaded.get(modelReadKeyOf(model));
      if (loaded) this.stand(model, loaded);
    }
    this.changed = true;
    this.doorsMoved();
    return true;
  }

  /** Turns the flames of the models to the eye of a camera, by where it stands in the scene. */
  face(camera: Matrix4): void {
    const turn = flameTurnTo(camera, this.flamePlace);
    if (turn.equals(this.flameTurn)) return;
    this.flameTurn.copy(turn);
    this.layFlames();
  }

  /**
   * Has the flames of the models sway on to a moment, in milliseconds, no oftener than one drawn by hand
   * would be redrawn. Answers when they are next to be drawn, or null where none burns or none may move:
   * for a reader who asks for less motion, or on a table drawn lightly, each stands as it was made.
   */
  burn(timeMs: number): number | null {
    if (!this.swaying || !this.anyBurning) return null;
    const next = this.burntToMs + FLAME_FRAME_MS;
    if (timeMs >= this.burntToMs && timeMs < next) return next;
    this.burntToMs = timeMs;
    this.layFlames();
    return timeMs + FLAME_FRAME_MS;
  }

  /** Whether the flames may move. */
  private get swaying(): boolean {
    return this.turns && this.standing;
  }

  private get anyBurning(): boolean {
    for (const herd of this.herds.values()) if (herd.flames) return true;
    for (const stood of this.stood.values()) if (stood.flames.length > 0) return true;
    return false;
  }

  /** Draws every flame where it stands now, turned to the eye. */
  private layFlames(): void {
    for (const herd of this.herds.values()) this.placeFlames(herd);
    for (const stood of this.stood.values()) this.placeOwnFlames(stood);
  }

  /** Stands the flames as they were made, where they may not move any longer. */
  private settleFlames(): void {
    if (this.swaying) return;
    this.burntToMs = 0;
    this.layFlames();
  }

  /** Writes where the flames of a herd's copies are drawn. */
  private placeFlames(herd: Herd): void {
    if (!herd.flames) return;
    const moved = new Set<InstancedMesh>();
    for (const { index, flame } of herd.flames) {
      const part = herd.parts[flame.part];
      part.setMatrixAt(index, flamePlacedAt(flame, this.flameTurn, this.burntToMs, this.flamePlace));
      part.count = Math.max(moved.has(part) ? part.count : 0, index + 1);
      moved.add(part);
    }
    for (const part of moved) {
      part.instanceMatrix.needsUpdate = true;
      part.computeBoundingSphere();
    }
    this.changed = true;
  }

  /** Draws the flames of a model stood as a copy of its own where it stands now, as those of a herd are. */
  private placeOwnFlames(stood: StoodModel): void {
    stood.flames.forEach(({ mesh, flame, within }, part) => {
      if (!mesh.parent) return;
      const placed = flamePlacementOf(stood.root.matrix, within, flame, part);
      mesh.matrixAutoUpdate = false;
      mesh.matrix
        .copy(mesh.parent.matrixWorld)
        .invert()
        .multiply(flamePlacedAt(placed, this.flameTurn, this.burntToMs, this.flamePlace));
      mesh.updateMatrixWorld(true);
      this.changed = true;
    });
  }

  /** Sets whether a model standing still plays the motion it stands in and moves its face, or holds its first pose. */
  setStanding(standing: boolean): void {
    if (standing === this.standing) return;
    this.standing = standing;
    this.settleFlames();
    this.settleStood();
  }

  /**
   * Lets the models move of themselves, the parts made to turn and the motions of the pieces' models,
   * or stands them as they were made, as for a reader who asks for less motion.
   */
  setTurning(turns: boolean): void {
    if (turns === this.turns) return;
    this.turns = turns;
    this.turnHerdsTo(turns ? this.turnedToMs : 0);
    this.settleFlames();
    if (!turns) this.turnedToMs = 0;
    this.settleStood();
    this.lay();
  }

  /** What the models are asked to do at the moment they were last moved on to, or now where they never were. */
  private moment(): { timeMs: number; moving: boolean; standing: boolean } {
    return { timeMs: this.movedToMs ?? performance.now(), moving: this.turns, standing: this.standing };
  }

  /**
   * Moves every model stood on to the moment again, as what it is asked to do there has changed,
   * whether it is moved on at all among it: what each plays is taken up again, from its first pose
   * where it stands still.
   */
  private settleStood(): void {
    const moment = this.moment();
    for (const stood of this.stood.values()) {
      stood.actor.resettle();
      stood.pace = stood.actor.advance(moment);
      this.place(stood);
    }
    this.changed = true;
  }

  /** Turns every part made to turn to where it stands at a moment; answers whether there is any. */
  private turnHerdsTo(timeMs: number): boolean {
    // A herd is laid where its parts stand at the moment last turned to, so one moment is turned to once.
    const moved = timeMs !== this.turnedToMs;
    this.turnedToMs = timeMs;
    let any = false;
    for (const herd of this.herds.values()) {
      if (!herd.turning) continue;
      any = true;
      // Nothing has turned since they were last placed: the moment stands, and so do the herds.
      if (!moved) continue;
      const turned = new Set<InstancedMesh>();
      for (const { index, spin } of herd.turning) {
        const part = herd.parts[spin.part];
        part.setMatrixAt(index, spinPlacedAt(spin, timeMs, this.turnedPlace));
        turned.add(part);
      }
      for (const part of turned) {
        part.instanceMatrix.needsUpdate = true;
        part.computeBoundingSphere();
      }
    }
    if (any && moved) this.changed = true;
    return any;
  }

  /** Whether anything was read, stood or moved since this was last asked, which wants drawing. */
  takeChanged(): boolean {
    const changed = this.changed;
    this.changed = false;
    return changed;
  }

  /** Lets go of every model stood or herded, of the models read, and of the reader; nothing is drawn after. */
  dispose(): void {
    this.disposed = true;
    this.letGoOfAll();
    this.reader.dispose();
  }

  /** Takes every model stood or herded out of the scene, and lets go of every model read. */
  private letGoOfAll(): void {
    for (const stood of this.stood.values()) {
      this.group.remove(stood.root);
      forgetDrawn(stood.root);
      releaseCutShapes(stood.root);
      stood.actor.dispose();
    }
    this.stood.clear();
    for (const herd of this.herds.values()) this.unherd(herd);
    this.herds.clear();
    for (const loaded of this.loaded.values()) if (loaded) letGoOfWhole(loaded);
    this.loaded.clear();
    this.readUrls.clear();
    this.loading.clear();
    this.reading++;
    this.unused.clear();
    if (this.sweepTimer !== null) clearTimeout(this.sweepTimer);
    this.sweepTimer = null;
  }

  /**
   * Stands every model laid where its piece is, reading first any not read yet: a model that moves
   * as a copy of its own (see {@link standsApart}), and the copies of one that does not together in
   * its herd.
   */
  private lay(): void {
    const wanted = new Map(this.laid.map((model) => [model.owner, model]));
    for (const owner of this.actsOver.keys())
      if (wanted.get(owner)?.act?.key !== this.actsOver.get(owner)) this.actsOver.delete(owner);
    for (const [owner, stood] of this.stood) {
      const one = wanted.get(owner);
      const loaded = this.loaded.get(stood.key);
      if (
        one &&
        loaded &&
        modelReadKeyOf(one) === stood.key &&
        (one.cutFaces ?? '') === stood.cut &&
        !!one.throwsNoShadow === stood.shadowless &&
        this.standsApart(one, loaded)
      ) {
        continue;
      }
      if (one && this.redressed(stood, one)) continue;
      this.group.remove(stood.root);
      forgetDrawn(stood.root);
      releaseCutShapes(stood.root);
      stood.actor.dispose();
      this.stood.delete(owner);
    }
    const flocks = new Map<string, Flock>();
    for (const model of this.laid) {
      const key = modelReadKeyOf(model);
      let loaded = this.loaded.get(key);
      if (loaded === undefined) {
        this.readFor(key, model);
        loaded = this.loaded.get(key);
      }
      if (!loaded) continue;
      if (this.standsApart(model, loaded)) {
        this.stand(model, loaded);
        continue;
      }
      const shadowless = !!model.throwsNoShadow;
      const herdKey = shadowless ? `${key}${SHADOWLESS_HERD}` : key;
      const flock = flocks.get(herdKey);
      if (flock) flock.models.push(model);
      else flocks.set(herdKey, { key, shadowless, models: [model] });
    }
    for (const [herdKey, herd] of this.herds) if (!flocks.has(herdKey) && herd.copies > 0) this.rest(herd);
    this.flocks = flocks;
    for (const [herdKey, flock] of flocks) this.herd(herdKey, this.loaded.get(flock.key)!, flock);
    this.noteUnused();
    this.tellSpouts();
    this.changed = true;
  }

  /**
   * Has a model stood as a copy of its own go on as it stands where its piece is now drawn otherwise
   * alone, with other effects on its picture or as less or more opaque, as one in stealth or looked
   * through to what is behind it: the copy, its pose and the motion it is playing go on, its meshes
   * wearing the materials of the copy read for the new look, and what is drawn first to say where it
   * lies hung on them or taken off as that look fades it or not. Answers whether it went on; not for a
   * piece changed in anything else, nor for a look not read yet, nor one drawn with the other copies.
   */
  private redressed(stood: StoodModel, one: TableWorldModel): boolean {
    if (
      modelBaseKeyOf(one) !== baseKeyOf(stood.key) ||
      (one.cutFaces ?? '') !== stood.cut ||
      !!one.throwsNoShadow !== stood.shadowless
    )
      return false;
    const key = modelReadKeyOf(one);
    if (!this.loaded.has(key)) this.readFor(key, one);
    const loaded = this.loaded.get(key);
    if (!loaded || !this.standsApart(one, loaded)) return false;
    const worn = meshesOf(loaded.gltf.scene);
    const meshes = meshesOf(stood.root).filter((mesh) => !mesh.userData[DEPTH_FIRST]);
    for (const mesh of meshes) {
      for (const twin of mesh.children.filter((child) => child.userData[DEPTH_FIRST])) {
        mesh.remove(twin);
        forgetDrawn(twin);
      }
      const from: Mesh | undefined = worn[mesh.userData['partMesh'] as number];
      if (!from) continue;
      mesh.material = from.material;
      mesh.renderOrder = from.renderOrder;
    }
    if (loaded.depths) for (const mesh of meshes) drawDepthFirst(mesh, loaded.depths);
    stood.key = key;
    stood.effects = loaded.effects ?? null;
    return true;
  }

  /**
   * Whether a model is stood as a copy of its own rather than drawn with the other copies of it: one
   * that plays a motion or can be blended towards shapes, one a part of its piece is painted over,
   * one drawn with the effects on its piece's picture or less than whole, one down, which stays as its
   * going down left it, and one a hand is moving now, walking or acting, until the act is through,
   * whether or not it is still asked for.
   */
  private standsApart(model: TableWorldModel, loaded: LoadedModel): boolean {
    if (loaded.animated || loaded.shaped || model.ownCopy || loaded.effects) return true;
    if (!motionsOf(model.model).made) return false;
    if (model.act && actHolds(model.act)) return true;
    if (!this.turns) return false;
    if (model.walking || this.stood.get(model.owner)?.actor.acting) return true;
    return model.act !== undefined && this.actsOver.get(model.owner) !== model.act.key;
  }

  /** Tells where the spouts of the models laid stand on the table, whenever they are not where they were last told. */
  private tellSpouts(): void {
    const spouts = this.laid.flatMap((model) => spoutsOf(model, this.loaded.get(modelReadKeyOf(model)) ?? null));
    const told = JSON.stringify(spouts);
    if (told === this.toldSpouts) return;
    this.toldSpouts = told;
    this.spoutsMoved(spouts);
  }

  /**
   * Notes when each model read stopped being laid, one that could not be read as well, and has those
   * that have gone unused long enough let go of then, to be read again should one be laid again. A
   * model laid again before that is kept as though it had never gone.
   */
  private noteUnused(): void {
    this.unused.note([...this.loaded.keys()], new Set(this.laid.map(modelReadKeyOf)), performance.now());
    this.sweepLater();
  }

  /** Has the layer swept when the next model unused is due, keeping a sweep already set for no later. */
  private sweepLater(): void {
    const now = performance.now();
    const wait = this.unused.nextDueIn(now);
    if (wait === null || (this.sweepTimer !== null && this.sweepDueAt <= now + wait)) return;
    if (this.sweepTimer !== null) clearTimeout(this.sweepTimer);
    this.sweepDueAt = now + wait;
    this.sweepTimer = setTimeout(() => {
      this.sweepTimer = null;
      this.sweep();
    }, wait);
  }

  /** Lets go of every model that has gone unused for `UNUSED_MODEL_KEEP_MS`: its meshes, materials and pictures. */
  private sweep(): void {
    for (const key of this.unused.takeDue(performance.now())) {
      const loaded = this.loaded.get(key);
      this.loaded.delete(key);
      if (loaded) this.letGoOf(key, loaded);
      this.readUrls.delete(key);
    }
    this.sweepLater();
  }

  /**
   * Lets go of a model read: what its copies are drawn together by, its materials, and its meshes' shapes and
   * pictures too unless another copy read of the same bytes, which shares them, is still held (see {@link variantOf}).
   */
  private letGoOf(key: string, loaded: LoadedModel): void {
    for (const herdKey of [key, `${key}${SHADOWLESS_HERD}`]) {
      const herd = this.herds.get(herdKey);
      if (herd) this.unherd(herd);
      this.herds.delete(herdKey);
    }
    if (this.twinOf(key, 'loaded')) {
      disposeMaterialsOf(loaded.gltf.scene);
      letGoOfDepths(loaded);
    } else letGoOfWhole(loaded);
  }

  /** The key of another copy held, or being read, of the same bytes as the one kept by `key`. */
  private twinOf(key: string, held: 'loaded' | 'loading'): string | null {
    const url = this.readUrls.get(key);
    for (const [other, otherUrl] of this.readUrls) {
      if (other === key || otherUrl !== url) continue;
      if (held === 'loading' ? this.loading.has(other) : this.loaded.get(other)) return other;
    }
    return null;
  }

  /** Stands a model that moves where its piece is, as a copy of its own, doing what its piece asks of it. */
  private stand(laid: TableWorldModel, loaded: LoadedModel): void {
    const model = this.doors.drawn(laid);
    let stood = this.stood.get(model.owner);
    if (!stood) {
      stood = this.instanceOf(model, loaded);
      this.stood.set(model.owner, stood);
      this.group.add(stood.root);
    }
    const inner = stood.root.children[0];
    inner.position.set(-loaded.foot.x, -loaded.foot.y, -loaded.foot.z);
    const { frame, scaling } = placementPartsOf(model, loaded);
    stood.frame.copy(frame);
    stood.placed.copy(frame).multiply(scaling);
    stood.foot.set(model.foot.x, model.foot.z + model.altitudePx, model.foot.y);
    towardOf(model, stood.placed, stood.toward);
    stood.widthPx = Math.max(1, model.footprintPx);
    stood.heightPx = Math.max(0, model.heightPx);
    const moment = this.moment();
    stood.actor.cast(model.model);
    stood.actor.walk(model.walking, moment.timeMs);
    stood.actor.perform(model.act ?? null);
    stood.actor.speak(model.speaking === true);
    stood.pace = stood.actor.advance(moment);
    stood.effects?.thin(model.opacity ?? 1);
    this.place(stood);
  }

  /**
   * Puts a model stood where it is placed for its piece, moved first as the effects on its piece's
   * picture move the picture at the moment, then from there as a hand moves it now. What the effects do
   * at the moment is written for its materials as well: each in its still look where nothing may move.
   */
  private place(stood: StoodModel): void {
    let placed = stood.placed;
    if (stood.effects) {
      const sample = stood.effects.sampleAt(this.moment().timeMs, !this.turns);
      stood.effects.write(sample);
      placed = effectMotionOf(sample, stood.frame, stood.widthPx, stood.heightPx, this.effectPlace).multiply(
        stood.placed
      );
    }
    stood.root.matrix.copy(
      posedPlacement(placed, stood.foot, stood.toward, stood.actor.pose, stood.widthPx, this.posedPlace)
    );
    stood.root.updateMatrixWorld(true);
    this.placeOwnFlames(stood);
  }

  /**
   * Stands the copies of a model that plays no motion where their pieces are, its herd grown where it is
   * too small. A herd is kept by the model and by whether its copies throw shadows, which none of them
   * does where it is shadowless. One whose copies are the very ones it was last laid for is left as it stands:
   * the models are laid anew with every step of a piece, and all the walls and the furniture of a table with them.
   */
  private herd(herdKey: string, loaded: LoadedModel, { models, shadowless }: Flock): void {
    const flock = models.map((model) => this.doors.drawn(model));
    const before = this.herds.get(herdKey)?.laidFrom;
    if (before?.loaded === loaded && before.turns === this.turns && sameList(before.flock, flock)) return;
    const walls = loaded.joined && flock.every((model) => model.boxPx) ? wallsOf(flock, loaded) : null;
    const placed = walls ? [] : flock.map((model) => placedPartsOf(model, loaded, this.turns ? this.turnedToMs : 0));
    const placements = placed.map((copy) => copy.placements);
    const burning = placed.flatMap((copy) => copy.flames);
    const counts = loaded.parts.map(
      ({ flame }, part) =>
        walls?.[part].length ??
        (flame
          ? burning.filter((one) => one.part === part).length
          : placements.reduce((sum, each) => sum + each[part].length, 0))
    );
    let herd = this.herds.get(herdKey);
    if (!herd || counts.some((count, part) => herd!.capacities[part] < count)) {
      if (herd) this.unherd(herd);
      const capacities = counts.map((count) => Math.max(4, 2 ** Math.ceil(Math.log2(Math.max(1, count)))));
      herd = {
        parts: loaded.parts.map(({ mesh, spin, flame }, index) => {
          const part = new CopiesMesh(mesh.geometry, mesh.material, capacities[index], this.spares);
          part.visible = mesh.visible;
          part.castShadow = !spin && !flame && !shadowless;
          part.receiveShadow = true;
          part.matrixAutoUpdate = false;
          this.group.add(part);
          return part;
        }),
        capacities,
        copies: 0,
      };
      this.herds.set(herdKey, herd);
    }
    herd.copies = flock.length;
    herd.laidFrom = { loaded, flock, turns: this.turns };
    const turning: { index: number; spin: SpinPlacement }[] = [];
    const laid = loaded.parts.map(() => 0);
    for (const copy of placed) {
      for (const spin of copy.spins) turning.push({ index: laid[spin.part], spin });
      copy.placements.forEach((each, part) => (laid[part] += each.length));
    }
    herd.turning = turning.length > 0 ? turning : undefined;
    const lit = loaded.parts.map(() => 0);
    herd.flames = burning.length > 0 ? burning.map((flame) => ({ index: lit[flame.part]++, flame })) : undefined;
    if (walls) {
      herd.walls = {
        stands: walls,
        sunk: herd.walls?.sunk ?? new SunkWalls(this.group, herd.parts, !shadowless, this.spares),
      };
      this.placeWalls(herd, herd.walls);
      return;
    }
    this.placeHerd(herd, placements);
    this.placeFlames(herd);
  }

  /**
   * Writes where the parts of joined walls are drawn, those that have sunk any of the way into the floor apart. Once
   * any wall of the table has sunk, whatever else may is made ready to.
   */
  private placeWalls(herd: Herd, walls: NonNullable<Herd['walls']>): void {
    walls.sunk.begin();
    herd.parts.forEach((part, index) => {
      let at = 0;
      for (const stand of walls.stands[index]) {
        const share = stand.low ? (stand.door ? this.opening : this.sinking).shareOver(stand.over) : 0;
        if (share <= 0 && stand.low && this.hasSunk) walls.sunk.ready(index);
        if (share > 0) walls.sunk.add(index, stand, share);
        else if (!stand.onlyLow) part.setMatrixAt(at++, stand.tall);
      }
      part.count = at;
      part.instanceMatrix.needsUpdate = true;
      part.computeBoundingSphere();
    });
    walls.sunk.end();
  }

  /** Writes where the copies of a herd's parts are drawn. */
  private placeHerd(herd: Herd, placements: readonly Matrix4[][][]): void {
    herd.parts.forEach((part, index) => {
      let at = 0;
      for (const each of placements) for (const matrix of each[index]) part.setMatrixAt(at++, matrix);
      part.count = at;
      part.instanceMatrix.needsUpdate = true;
      part.computeBoundingSphere();
    });
  }

  /**
   * Has a herd draw nothing while no copy of its model is laid. It is kept for as long as the model read is
   * ({@link UNUSED_MODEL_KEEP_MS}): the graphics card lets go of what it built for a thing as the last of them goes, and
   * a lamp that goes with its wall as that sinks would have the picture stand still each time it comes back.
   */
  private rest(herd: Herd): void {
    herd.copies = 0;
    herd.turning = herd.flames = herd.laidFrom = undefined;
    if (!herd.walls) return this.placeHerd(herd, []);
    herd.walls = { ...herd.walls, stands: herd.parts.map(() => []) };
    this.placeWalls(herd, herd.walls);
  }

  private unherd(herd: Herd): void {
    for (const part of herd.parts) {
      this.group.remove(part);
      part.dispose();
    }
    herd.walls?.sunk.dispose();
  }

  /**
   * A copy of a model of its own, for a piece: its meshes told by their order in the model, the faces
   * of the piece's lost parts cut out, and, for a model drawn less than whole, each mesh drawn first to
   * say where it lies, once all that moves it has taken its meshes (see {@link drawDepthFirst}).
   */
  private instanceOf(model: TableWorldModel, loaded: LoadedModel): StoodModel {
    const inner = cloneSkinned(loaded.gltf.scene) as Object3D;
    const root = new Group();
    root.matrixAutoUpdate = false;
    root.add(inner);
    root.userData['owner'] = model.owner;
    const cut = partFacesOf(model.cutFaces ?? '');
    const shadowless = !!model.throwsNoShadow;
    const meshes = meshesOf(inner);
    meshes.forEach((mesh, index) => {
      mesh.userData['partMesh'] = index;
      if (shadowless) mesh.castShadow = false;
      const triangles = cut.get(index);
      if (triangles) mesh.geometry = cutGeometry(mesh.geometry, triangles);
    });
    const flames = ownFlamesOf(loaded, meshes, model.putOut === true);
    const actor = new ModelActor(inner, loaded.gltf.animations, model.owner, loaded.rig ?? null);
    const depths = loaded.depths;
    if (depths) for (const mesh of meshes) drawDepthFirst(mesh, depths);
    return {
      owner: model.owner,
      key: modelReadKeyOf(model),
      cut: model.cutFaces ?? '',
      shadowless,
      root,
      actor,
      flames,
      placed: new Matrix4(),
      frame: new Matrix4(),
      foot: new Vector3(),
      toward: new Vector3(0, 0, 1),
      widthPx: 1,
      heightPx: 0,
      pace: 'still',
      effects: loaded.effects ?? null,
    };
  }

  /** Reads a model as its piece or block has it drawn, kept by the key given (see {@link read}). */
  private readFor(key: string, model: TableWorldModel): void {
    this.read(
      key,
      { url: model.url, motions: motionsOfModel(model) },
      isAppModelTold(model.model.identifier),
      moonlitFor(model),
      lookOf(model.model),
      modelShownOf(model),
      model.putOut === true
    );
  }

  /**
   * Reads a model from bytes held here, its materials made over for the scene as its piece has them drawn (`look`), and
   * with the effects on its piece's picture and as opaque as it is drawn (`shown`), and asks for a frame once it is
   * read, kept by `key` (see `modelReadKeyOf`). The glow it was made with is kept only for one of the app's own
   * (`ownGlow`) whose fire is not out (`putOut`), and it is greyed by the world's moonlight only as a block
   * (`moonlit`). Bytes another copy is held of, for a piece where this is for a block or drawn another way, are not
   * read again: the copy is made of the other (see {@link variantOf}), and one waits for the other being read. A model
   * that comes after all read were let go of is let go of as it comes.
   */
  private read(
    key: string,
    source: ModelSource,
    ownGlow: boolean,
    moonlit: boolean,
    look: ModelLook,
    shown: ModelShown | null = null,
    putOut = false
  ): void {
    if (this.loading.has(key)) return;
    this.readUrls.set(key, `${source.url}${motionsReadOf(source.motions)}`);
    const twin = this.twinOf(key, 'loaded');
    if (twin) {
      this.loaded.set(key, this.variantOf(this.loaded.get(twin)!, moonlit, look, shown, putOut));
      return;
    }
    if (this.twinOf(key, 'loading')) return;
    this.loading.add(key);
    const reading = this.reading;
    const stale = () => this.disposed || reading !== this.reading;
    this.parse(source, ownGlow, moonlit, look, this.detail, this.picturePx, shown, putOut).then(
      (loaded) => {
        if (stale()) {
          if (loaded) letGoOfWhole(loaded);
          return;
        }
        this.loaded.set(key, loaded);
        this.settle(key);
      },
      () => {
        if (stale()) return;
        this.loaded.set(key, null);
        this.settle(key);
      }
    );
  }

  /** A model read from bytes held here, or null for one that is not to be drawn. */
  private async parse(
    source: ModelSource,
    ownGlow: boolean,
    moonlit: boolean,
    look: ModelLook,
    detail: ModelDetail,
    picturePx: number,
    shown: ModelShown | null,
    putOut: boolean
  ): Promise<LoadedModel | null> {
    const read = await this.reader.read(source.url);
    if (!read) return null;
    const gltf = {
      scene: read.scene,
      animations: [...read.animations, ...(await this.givenMotions(read.rig, source))],
    };
    const { made, worn } = madeOf(gltf.scene, materialIndexIn(read));
    const drawn = new Set<Texture>();
    const undrawn = new Set<Texture>();
    for (const one of made.flat()) {
      for (const picture of drawnPicturesOf(one, detail, ownGlow)) drawn.add(picture);
      for (const picture of one.pictures) undrawn.add(picture);
    }
    for (const picture of drawn) undrawn.delete(picture);
    await bringDownReadPictures(drawn, picturePx);
    releaseReadPictures(drawn, undrawn);
    for (const picture of undrawn) picture.dispose();
    for (const material of worn) material.dispose();
    const effects = shown ? new ModelEffectNodes(shown) : null;
    const depths = this.wear(gltf.scene, made, look, moonlit, ownGlow, detail, effects, putOut);
    return { ...measured(gltf), made, ownGlow, ...(read.rig ? { rig: read.rig } : {}), ...shownWith(effects, depths) };
  }

  /**
   * The motions for VRM models given to a model, made into motions of its own bones, each under the
   * name it is given by; none for a model that is no VRM, and none of those not held here yet, nor of
   * those that cannot be read, which the model goes without.
   */
  private async givenMotions(rig: VrmRig | undefined, source: ModelSource): Promise<AnimationClip[]> {
    if (!rig) return [];
    const made: AnimationClip[] = [];
    for (const motion of source.motions) {
      if (!motion.url) continue;
      const read = await this.reader.readMotion(motion.url).catch(() => null);
      const clip = read ? rig.motionOf(read, motion.name) : null;
      if (clip) made.push(clip);
    }
    return made;
  }

  /**
   * A copy of a model read made of another read of the same bytes, for a piece where the other is for
   * a block or drawn another way: its meshes' shapes, its pictures and its motions shared with the
   * other, its materials its own, made as this copy has them drawn (`look`) and covered for the
   * moonlight as it is drawn (`moonlit`), and its measure the other's (see {@link measuredAs}). What
   * a VRM is rigged with goes with every copy, however the copy is measured; what the other is drawn
   * with of the effects on a piece's picture goes with none, each copy drawn with its own (`shown`).
   */
  private variantOf(
    other: LoadedModel,
    moonlit: boolean,
    look: ModelLook = MODEL_AS_MADE,
    shown: ModelShown | null = null,
    putOut = false
  ): LoadedModel {
    const scene = cloneSkinned(other.gltf.scene) as Group;
    const effects = shown ? new ModelEffectNodes(shown) : null;
    const depths = this.wear(scene, other.made, look, moonlit, other.ownGlow, this.detail, effects, putOut);
    const { effects: _theirs, depths: _theirDepths, ...variant } = measuredAs(other, scene);
    return { ...variant, ...(other.rig ? { rig: other.rig } : {}), ...shownWith(effects, depths) };
  }

  private settle(key: string): void {
    this.loading.delete(key);
    this.lay();
    this.arrived();
  }

  /**
   * Gives the meshes of a model's scene the scene's own materials, made of what theirs were made of as
   * the model's piece has them drawn: lit as the board is, veiled and darkened with it, throwing
   * shadows, and drawn with the effects on the piece's picture where it is drawn with any (`effects`).
   * A wall's kit of many parts is lit by the lamps alone (see `isWallKit`). A model with a fire burning in
   * it takes none of the glow of the lamps, its own among them, which would lie over it as a haze; one whose
   * fire is out (`putOut`) gives off no glow and wears the colours it has cold (see `putOutMaterial`).
   * Meshes made of the same material share the one made for it, and a mesh whose one material is left
   * undrawn is not drawn at all. Answers, for a model that may be drawn less than whole, the material
   * each mesh wearing each of them is first drawn with (see `wearPictureEffects`), or null.
   */
  private wear(
    scene: Object3D,
    made: readonly MadeOfMesh[],
    look: ModelLook,
    moonlit: boolean,
    ownGlow: boolean,
    detail: ModelDetail,
    effects: ModelEffectNodes | null = null,
    putOut = false
  ): ReadonlyMap<Material, Material> | null {
    const taking = isWallKit(scene) ? 'lamps' : !putOut && burns(scene) ? 'source' : 'lit';
    const dressed = new Map<MadeMaterial, ModelSceneMaterial>();
    const depths = new Map<Material, Material>();
    const wornFor = (one: MadeMaterial) => {
      let material = dressed.get(one);
      if (!material) {
        material = sceneMaterialFor(
          putOut ? putOutMaterial(one) : one,
          materialLookIn(look, one.key),
          look.finish,
          detail,
          ownGlow
        );
        this.dress(material, moonlit, taking);
        const depth = effects ? wearPictureEffects(material, effects) : null;
        if (depth) depths.set(material, depth);
        dressed.set(one, material);
      }
      return material;
    };
    meshesOf(scene).forEach((mesh, index) => {
      const of = made[index];
      if (!of) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.material = isSeveral(of) ? of.map(wornFor) : wornFor(of);
      mesh.visible = isSeveral(of) || !materialLookIn(look, of.key).hidden;
    });
    return effects?.fades ? depths : null;
  }
}

/** Whether a model has a fire in it: any of its meshes a flame. */
function burns(scene: Object3D): boolean {
  return meshesOf(scene).some((mesh) => flameOf(mesh) !== null);
}

/**
 * The flames among the meshes of a copy of its own of a model, which throw no shadow: none for one
 * whose fire is out, whose flames are left undrawn.
 */
function ownFlamesOf(loaded: LoadedModel, meshes: readonly Mesh[], putOut: boolean): StoodModel['flames'] {
  if (!loaded.parts.some((part) => part.flame)) return [];
  const made = meshesOf(loaded.gltf.scene);
  const flames = loaded.parts.flatMap(({ mesh, flame, within }) => {
    const own: Mesh | undefined = meshes[made.indexOf(mesh)];
    return own && flame ? [{ mesh: own, flame, within }] : [];
  });
  for (const { mesh } of flames) {
    mesh.castShadow = false;
    if (putOut) mesh.visible = false;
  }
  return putOut ? [] : flames;
}

/** Where each part of a joined wall's kit stands for all the blocks drawn as it. */
function wallsOf(flock: readonly TableWorldModel[], loaded: LoadedModel): WallStand[][] {
  const stands: WallStand[][] = loaded.parts.map(() => []);
  for (const model of flock)
    wallStandsOf(model, loaded).forEach((each, part) => {
      for (const stand of each) stands[part].push(stand);
    });
  return stands;
}

function isSeveral(of: MadeOfMesh): of is readonly MadeMaterial[] {
  return Array.isArray(of);
}

/** The faster of two paces a model wants drawing at. */
function fasterOf(a: ActorPace, b: ActorPace): ActorPace {
  if (a === 'fast' || b === 'fast') return 'fast';
  return a === 'slow' || b === 'slow' ? 'slow' : 'still';
}

/**
 * Has a mesh of a copy of a model drawn less than whole drawn first to say where it lies (see
 * `depthFirstFor`), by a mesh of the same shape hung from it, bent by the same bones and blended
 * towards the same shapes, which throws no shadow and is never picked, and colours drawn after it,
 * once its own and those of the pictures standing up are drawn.
 */
function drawDepthFirst(mesh: Mesh, depths: ReadonlyMap<Material, Material>): void {
  const worn = mesh.material;
  const depth = Array.isArray(worn) ? worn.map((one) => depths.get(one)) : depths.get(worn);
  if (!depth || (Array.isArray(depth) && depth.some((one) => !one))) return;
  const first = depth as Material | Material[];
  const twin = mesh instanceof SkinnedMesh ? new SkinnedMesh(mesh.geometry, first) : new Mesh(mesh.geometry, first);
  if (mesh instanceof SkinnedMesh && twin instanceof SkinnedMesh) {
    twin.bindMode = mesh.bindMode;
    twin.bind(mesh.skeleton, mesh.bindMatrix);
  }
  twin.morphTargetInfluences = mesh.morphTargetInfluences;
  twin.morphTargetDictionary = mesh.morphTargetDictionary;
  twin.castShadow = false;
  twin.receiveShadow = false;
  twin.raycast = () => undefined;
  twin.renderOrder = FADED_DEPTH_ORDER;
  twin.userData[DEPTH_FIRST] = true;
  mesh.renderOrder = FADED_ORDER;
  mesh.add(twin);
}
