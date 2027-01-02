import { clamp } from '@axe/core/util/clamp';
import type { PictureEffectSample } from '@axe/domain/character/picture-effect';
import type { GridType } from '@axe/domain/tabletop/grid-type';
import type { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { SHEET_LIFT_PX } from '@axe/domain/tabletop/world/block-faces';
import { GroundCells } from '@axe/domain/tabletop/world/ground-cells';
import { lyingDrawOrder } from '@axe/domain/tabletop/world/lying-order';
import {
  type EyeAxes,
  LYING_LIFT_PX,
  spriteAxes,
  type SpritePictureEffects,
  type TableWorldLook,
  type TableWorldSprite,
} from '@axe/domain/tabletop/world/table-sprites';
import { boxOverGround } from '@axe/infrastructure/table-3d/face-geometry';
import { type FloorPull, HELD_OVER_FACES, LAID_OVER_FACES } from '@axe/infrastructure/table-3d/floor-order';
import { standOn } from '@axe/infrastructure/table-3d/furthest-first';
import { type FlatStand, liftToEye, type SeeingEye } from '@axe/infrastructure/table-3d/lift-to-eye';
import {
  PictureEffectNodes,
  type PictureGlowDetail,
  type WrittenPictureEffect,
} from '@axe/infrastructure/table-3d/picture-effect-nodes';
import type { DarknessTaking } from '@axe/infrastructure/table-3d/veil';
import { wearNumber, wornNumber, wornPicture } from '@axe/infrastructure/table-3d/worn-by-material';
import { sceneDirection } from '@axe/infrastructure/three-kit/board-space';
import { colourNode } from '@axe/infrastructure/three-kit/colour-node';
import { forgetDrawn } from '@axe/infrastructure/three-kit/dispose';
import { float, max, sRGBTransferEOTF, sRGBTransferOETF, vec4 } from 'three/tsl';
import {
  type BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  FrontSide,
  Group,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  PlaneGeometry,
  SRGBColorSpace,
  Texture,
  Vector3,
} from 'three/webgpu';

/** How many texture pixels a frame is drawn at per table pixel, at most, and how big it may get. */
const FRAME_DETAIL = 4;
const FRAME_MAX_PX = 1024;

/**
 * Where the sprites standing up come in the order things are drawn: after all that is laid over
 * the board, its layers, the grid and the canvases the page paints on it, such as where a piece
 * dragged may go. A standing picture writes depth even where its edge lets the board show through
 * it, and what lies under that edge drawn after it would leave the board unchanged there, as a rim
 * round the picture.
 */
export const STANDING_ORDER = 3;

/**
 * Where the sprites lying flat on a face come in the order things are drawn: after the board, the
 * blocks, the grid and the standing sprites, one after another from the lowest, so a card laid over
 * another is drawn over it however close the two lie.
 */
export const FIRST_LYING = 10;

/**
 * The layer the boards a standing picture throws its shadow with are kept on, which the shadows are
 * drawn from and the camera never looks at.
 */
export const SHADOW_CASTERS_LAYER = 1;

/**
 * How far off where it stands a picture held upright is drawn, to the side of the eye, in table pixels
 * (see {@link liftToEye}). Stood in the plane of the side of a block, as a note put in a frame made of one
 * is, it could not be told apart from the side by the depth, and showed through it in stripes or not at
 * all. It is between how far off its place the side of a block with no thickness is drawn and how far what
 * lies on a white board is lifted off it, so it shows over the one and under the other.
 */
const HELD_LIFT_PX = (SHEET_LIFT_PX + LYING_LIFT_PX) / 2;

/** How far into its picture a board throwing a shadow lets light through, as a share of its opacity. */
const CASTER_ALPHA_TEST = 0.5;

/**
 * The turn that lays a square of the scene, facing out along its z, along a sprite's directions
 * across and down: the square's x runs across, its y up against down, and it faces out of the side
 * the sprite is seen from in front.
 */
function turnAlong(across: { x: number; y: number; z: number }, down: { x: number; y: number; z: number }): Matrix4 {
  const x = sceneDirection(across).normalize();
  const y = sceneDirection(down).negate().normalize();
  const z = new Vector3().crossVectors(x, y).normalize();
  return new Matrix4().makeBasis(x, y, z);
}

/** Whether a sprite throws a shadow: a picture standing up that is shown and not told to throw none. */
export function throwsShadow(sprite: TableWorldSprite): boolean {
  return standsUp(sprite) && sprite.look.kind === 'picture' && !sprite.hidden && !sprite.throwsNoShadow;
}

/** Whether a sprite stands up off what it stands on, turned to the eye or held upright, rather than lying on it. */
function standsUp(sprite: TableWorldSprite): boolean {
  return sprite.facing === 'eye' || Math.abs(sprite.facing.down.z) > 0.5;
}

/** Whether a sprite is held upright a set way, rather than turned to the eye or lying on a face. */
function isHeld(sprite: TableWorldSprite): boolean {
  return sprite.order === undefined && sprite.facing !== 'eye';
}

/** How far ahead of the faces of the blocks a sprite is drawn, where it lies on one or may stand against one. */
function pullOf(sprite: TableWorldSprite): FloorPull | null {
  if (sprite.order !== undefined) return LAID_OVER_FACES;
  return isHeld(sprite) ? HELD_OVER_FACES : null;
}

/** An eye for working out the way a sprite lies that does not turn to the eye, which never reads it. */
const UNUSED_EYE: EyeAxes = { right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 0, z: 1 } };

/** Turns a sprite that faces the eye to an eye looking along these axes, and on by its own turn. */
function turnToEye(mesh: Mesh, sprite: TableWorldSprite, eye: EyeAxes): void {
  const { across, down } = spriteAxes(sprite, eye);
  mesh.quaternion.setFromRotationMatrix(turnAlong(across, down));
}

/** The raised ground of the floor, and how the table's cells are laid, which a sprite following it is laid over. */
export interface DrapedFloor {
  readonly surface: GroundSurface;
  readonly gridSize: number;
  readonly gridType: GridType;
}

/** A look drawn from a picture, one that has come from elsewhere or a frame drawn here, rather than one colour all over. */
type PicturedLook = Exclude<TableWorldLook, { kind: 'colour' }>;

interface Drawn {
  readonly mesh: Mesh;
  readonly look: string;
  /** The mesh it lies on over the raised ground, and what it was made for, while it follows the ground. */
  draped?: { readonly key: string; readonly geometry: BufferGeometry };
  /** The halo its glowing edge is drawn on round it, under it, where the effects on its picture make the edge glow. */
  readonly halo?: Mesh;
}

/** The effects laid on the picture a material draws, and the material of the halo round it where its edge glows. */
interface Effected {
  readonly nodes: PictureEffectNodes;
  readonly halo: MeshBasicNodeMaterial | null;
  /** What the pictures whose effects do alike at every moment share: the effects, and whether they lie flat. */
  readonly alike: string;
}

/** The effects a sprite's picture is drawn with: those it carries, where it shows a picture laid as a square. */
function effectsOf(sprite: TableWorldSprite): SpritePictureEffects | null {
  return sprite.look.kind === 'picture' && !sprite.drapes ? (sprite.pictureEffects ?? null) : null;
}

/**
 * The sprites of the pieces on the table, each a square of the scene stretched to its size and laid
 * where it lies. A sprite turned to the eye is turned again each time the camera turns. Sprites
 * showing the same thing the same way share one material. A sprite of one colour is drawn in it at
 * its own opacity, with no picture: as the back of a white board.
 *
 * A piece's picture with effects laid on it is drawn with a material of its own kind, which the effects
 * colour, fade and move as they do at the moment (see {@link PictureEffectNodes}), and with a halo
 * round it where its edge glows. Only the picture moves: the boards it throws its shadow with, and
 * where it is picked, stay where it stands.
 */
export class SpriteLayer {
  readonly group = new Group();
  private readonly square = new PlaneGeometry(1, 1);
  private readonly drawn = new Map<string, Drawn>();
  private readonly materials = new Map<string, MeshBasicNodeMaterial>();
  private readonly frames = new Map<string, CanvasTexture>();
  /** The boards a standing picture throws its shadow with, crossed, so the shadow stays put as the camera turns. */
  private readonly casters = new Map<string, { readonly group: Group; readonly look: string }>();
  private readonly casterMaterials = new Map<string, MeshBasicNodeMaterial>();
  private facingEye: readonly { readonly mesh: Mesh; readonly sprite: TableWorldSprite }[] = [];
  private eye: EyeAxes | null = null;
  /** The pictures held upright a set way, and where each stands before it is lifted to the eye. */
  private held: readonly { readonly mesh: Mesh; readonly stand: FlatStand }[] = [];
  private seenFrom: SeeingEye | null = null;
  /** The raised ground of the floor a sprite that follows it lies over, or null where the floor is flat. */
  private floor: DrapedFloor | null = null;
  /** The floor's raised ground cell by cell, as the sprites that follow it are laid over it. */
  private groundCells: GroundCells | null = null;
  private groundGeneration = 0;
  /** The pictures drawn with effects laid on them, by the look their material is shared by. */
  private readonly effected = new Map<string, Effected>();
  /** Whether the effects may move the pictures, or hold each still, as for a reader who asks for less motion. */
  private effectsMove = true;
  /** How the effects are drawn, as the quality the table is drawn at has them. */
  private effectDetail: PictureGlowDetail = 'full';
  /** The moment the effects were last moved to, in milliseconds, which a picture laid since starts at. */
  private effectsAtMs = 0;
  /** The sprites laid last, laid again as the way the effects are drawn changes. */
  private laid: readonly TableWorldSprite[] = [];
  /** How many shown pictures are drawn with effects, and whether any of those effects move. */
  private shownEffected = { count: 0, moving: false };

  constructor(
    private readonly pictureOf: (url: string) => Texture,
    private readonly dress: (material: MeshBasicNodeMaterial, taking: DarknessTaking) => void = () => undefined
  ) {}

  /**
   * Lays the sprites that follow the ground over the floor's raised ground from the next time they are
   * laid out, or flat again where there is none.
   */
  setGround(floor: DrapedFloor | null): void {
    const was = this.floor;
    if (floor === was) return;
    if (
      floor &&
      was &&
      floor.surface === was.surface &&
      floor.gridSize === was.gridSize &&
      floor.gridType === was.gridType
    ) {
      return;
    }
    this.floor = floor;
    this.groundCells = floor ? new GroundCells(floor.surface, floor.gridSize, floor.gridType) : null;
    this.groundGeneration++;
  }

  /** How many standing pictures throw a shadow with boards of their own. */
  get casterCount(): number {
    return this.casters.size;
  }

  /** Shows the sprites whose pictures have come since, with the shadows they throw. */
  picturesCame(): void {
    for (const material of this.materials.values()) showOnceCome(material);
    for (const material of this.casterMaterials.values()) showOnceCome(material);
    for (const { halo } of this.effected.values()) if (halo) showOnceCome(halo);
  }

  /** How many pictures shown are drawn with effects laid on them. */
  get effectedCount(): number {
    return this.shownEffected.count;
  }

  /** What the effects on a sprite's picture are drawn with now, or null for a sprite drawn without any. */
  effectsWrittenFor(id: string): WrittenPictureEffect | null {
    const drawn = this.drawn.get(id);
    return (drawn && this.effected.get(drawn.look)?.nodes.written) ?? null;
  }

  /**
   * Moves the effects laid on the pictures to where they are at a moment, in milliseconds, and answers
   * whether any shown picture's effects move, so that the next frame is drawn too: with every frame,
   * or thirty times a second where the table is drawn lightly. A table with no effect that moves on it,
   * or one asked for less motion, is not drawn again for them.
   */
  advance(timeMs: number): boolean | 'slowly' {
    this.effectsAtMs = timeMs;
    if (!this.effectsMove || !this.shownEffected.moving) return false;
    this.writeEffects();
    return this.effectDetail === 'light' ? 'slowly' : true;
  }

  /**
   * Lets the effects laid on the pictures move them, or holds each in its still look, which keeps what
   * it says: a floating piece still floats. Answers whether that changed, which wants drawing.
   */
  setEffectsMoving(moving: boolean): boolean {
    if (moving === this.effectsMove) return false;
    this.effectsMove = moving;
    this.writeEffects();
    return true;
  }

  /**
   * Draws the effects laid on the pictures as finely as a quality of the table asks: the glowing edges
   * read from more points or from fewer, which has those pictures' materials made again.
   */
  setEffectDetail(detail: PictureGlowDetail): void {
    if (detail === this.effectDetail) return;
    this.effectDetail = detail;
    this.set(this.laid);
  }

  /** Writes what the effects of every picture drawn with them do at the moment they were last moved to. */
  private writeEffects(): void {
    const samples = new Map<string, PictureEffectSample>();
    for (const { nodes, alike } of this.effected.values()) {
      let sample = samples.get(alike);
      if (!sample) {
        sample = nodes.sampleAt(this.effectsAtMs, !this.effectsMove);
        samples.set(alike, sample);
      }
      nodes.write(sample);
    }
  }

  /**
   * Lays out the sprites the scene holds now, making only the ones not drawn before. A picture that
   * has not come yet is drawn as nothing until it has, as the page leaves out a picture it has not
   * read: the graphics card would draw it in the meanwhile as a black board, or as nothing at all. It
   * is its material that is kept from being drawn, which every sprite showing it shares, so the
   * sprites stand in the scene all the while, and the graphics card is readied for them as they come.
   */
  set(sprites: readonly TableWorldSprite[]): void {
    this.laid = sprites;
    const wanted = new Set<string>();
    const facingEye: { mesh: Mesh; sprite: TableWorldSprite }[] = [];
    const held: { mesh: Mesh; stand: FlatStand }[] = [];
    for (const sprite of sprites) {
      wanted.add(sprite.id);
      const look = lookKey(sprite, this.effectDetail);
      let drawn = this.drawn.get(sprite.id);
      if (drawn && drawn.look !== look) {
        this.forget(drawn);
        drawn = undefined;
      }
      if (!drawn) {
        drawn = this.made(look, sprite);
        this.drawn.set(sprite.id, drawn);
        this.group.add(drawn.mesh);
      }
      const mesh = drawn.mesh;
      mesh.renderOrder = STANDING_ORDER;
      mesh.visible = !sprite.hidden;
      if (this.drape(drawn, sprite)) continue;
      mesh.position.copy(sceneDirection(sprite.centre));
      const [middle, half] = [sprite.centre.z, sprite.heightPx / 2];
      const stand = standsUp(sprite) ? { from: middle - half, to: middle + half } : null;
      for (const drawnAt of drawn.halo ? [mesh, drawn.halo] : [mesh]) standOn(drawnAt, stand);
      mesh.scale.set(sprite.widthPx, sprite.heightPx, 1);
      if (sprite.facing === 'eye') {
        facingEye.push({ mesh, sprite });
        if (this.eye) turnToEye(mesh, sprite, this.eye);
      } else {
        const { across, down } = spriteAxes(sprite, UNUSED_EYE);
        mesh.quaternion.setFromRotationMatrix(turnAlong(across, down));
        if (isHeld(sprite)) {
          const front = new Vector3(0, 0, 1).applyQuaternion(mesh.quaternion);
          const stand = { middle: mesh.position.clone(), front, width: sprite.widthPx, height: sprite.heightPx };
          held.push({ mesh, stand });
        }
      }
    }
    this.held = held;
    this.liftHeld();
    for (const [id, drawn] of this.drawn) {
      if (wanted.has(id)) continue;
      this.forget(drawn);
      this.drawn.delete(id);
    }
    this.groundCells?.settle();
    this.layCasters(sprites);
    this.facingEye = facingEye;
    this.stackLying(sprites);
    this.forgetUnused();
    this.tallyEffected();
  }

  /**
   * A sprite's mesh, made afresh, with the halo its glowing edge is drawn on where its picture's
   * effects make the edge glow: made first, so that of the two, at one distance and in one place in
   * the order, the halo is drawn first and the picture over it. A picture the effects move is drawn
   * however near the edge of the view it stands, as they may carry it past the square it stands on.
   */
  private made(look: string, sprite: TableWorldSprite): Drawn {
    const material = this.material(look, sprite);
    const effected = this.effected.get(look);
    const halo = effected?.halo ? new Mesh(this.square, effected.halo) : undefined;
    const mesh = new Mesh(this.square, material);
    if (effected) mesh.frustumCulled = false;
    if (halo) {
      halo.frustumCulled = false;
      mesh.add(halo);
    }
    return { mesh, look, ...(halo ? { halo } : {}) };
  }

  /**
   * Counts the pictures shown with effects laid on them, and whether any of those effects move, and
   * draws each halo at the picture's place in the order.
   */
  private tallyEffected(): void {
    let count = 0;
    let moving = false;
    for (const drawn of this.drawn.values()) {
      if (drawn.halo) drawn.halo.renderOrder = drawn.mesh.renderOrder;
      const effected = this.effected.get(drawn.look);
      if (!effected || !drawn.mesh.visible) continue;
      count++;
      moving ||= effected.nodes.moves;
    }
    this.shownEffected = { count, moving };
  }

  /**
   * Lays a sprite that follows the ground over the floor's raised ground, on the ground's mesh cut to
   * its box, on the board and off it alike, made anew only as the ground, its box or its lift changes;
   * or back on the square it is otherwise laid on. Answers whether it lies over the ground.
   */
  private drape(drawn: Drawn, sprite: TableWorldSprite): boolean {
    const mesh = drawn.mesh;
    const cells = this.groundCells;
    if (!sprite.drapes || !cells) {
      if (drawn.draped) {
        drawn.draped.geometry.dispose();
        drawn.draped = undefined;
        mesh.geometry = this.square;
      }
      return false;
    }
    const box = {
      x: sprite.centre.x - sprite.widthPx / 2,
      y: sprite.centre.y - sprite.heightPx / 2,
      width: sprite.widthPx,
      height: sprite.heightPx,
    };
    const key = `${this.groundGeneration}|${box.x}|${box.y}|${box.width}|${box.height}|${sprite.drapes.liftPx}`;
    if (drawn.draped?.key !== key) {
      drawn.draped?.geometry.dispose();
      drawn.draped = { key, geometry: boxOverGround(cells.meshOver(box), box, sprite.drapes.liftPx) };
      mesh.geometry = drawn.draped.geometry;
    }
    mesh.position.set(0, 0, 0);
    mesh.scale.set(1, 1, 1);
    mesh.quaternion.identity();
    return true;
  }

  /** Takes a sprite's mesh out of the scene, and the mesh it lay on over the ground with it. */
  private forget(drawn: Drawn): void {
    this.group.remove(drawn.mesh);
    forgetDrawn(drawn.mesh);
    drawn.draped?.geometry.dispose();
  }

  /** Draws the sprites lying flat on a face one after another, in the order {@link lyingDrawOrder} gives. */
  private stackLying(sprites: readonly TableWorldSprite[]): void {
    for (const [index, place] of lyingDrawOrder(sprites)) {
      const drawn = this.drawn.get(sprites[index].id);
      if (drawn) drawn.mesh.renderOrder = FIRST_LYING + place;
    }
  }

  /**
   * Turns the sprites that face the eye to an eye that now looks along these axes, and lifts those held
   * upright to where it now is.
   */
  face(axes: EyeAxes, seenFrom: SeeingEye): void {
    this.eye = axes;
    this.seenFrom = seenFrom;
    for (const { mesh, sprite } of this.facingEye) turnToEye(mesh, sprite, axes);
    this.liftHeld();
  }

  private liftHeld(): void {
    if (!this.seenFrom) return;
    for (const { mesh, stand } of this.held) liftToEye(mesh, stand, HELD_LIFT_PX, this.seenFrom);
  }

  /**
   * Stands two boards crossed where each standing picture stands, wearing it, for the shadow it throws:
   * a picture turned to the eye would throw a shadow that turned with the camera, and its shadows would
   * have to be drawn again every time the camera moved. A picture that throws no shadow gets none.
   */
  private layCasters(sprites: readonly TableWorldSprite[]): void {
    const wanted = new Set<string>();
    for (const sprite of sprites) {
      const { look: shown } = sprite;
      if (!throwsShadow(sprite) || shown.kind !== 'picture') continue;
      wanted.add(sprite.id);
      const look = shown.url;
      let caster = this.casters.get(sprite.id);
      if (caster && caster.look !== look) {
        this.group.remove(caster.group);
        forgetDrawn(caster.group);
        caster = undefined;
      }
      if (!caster) {
        const material = this.casterMaterial(look);
        const group = new Group();
        for (const turn of [0, Math.PI / 2]) {
          const board = new Mesh(this.square, material);
          board.rotation.y = turn;
          board.castShadow = true;
          board.layers.set(SHADOW_CASTERS_LAYER);
          group.add(board);
        }
        caster = { group, look };
        this.casters.set(sprite.id, caster);
        this.group.add(group);
      }
      caster.group.position.copy(sceneDirection(sprite.centre));
      caster.group.scale.set(sprite.widthPx, sprite.heightPx, sprite.widthPx);
    }
    for (const [id, caster] of this.casters) {
      if (wanted.has(id)) continue;
      this.group.remove(caster.group);
      forgetDrawn(caster.group);
      this.casters.delete(id);
    }
    const worn = new Set([...this.casters.values()].map((caster) => caster.look));
    for (const [url, material] of this.casterMaterials) {
      if (worn.has(url)) continue;
      material.dispose();
      this.casterMaterials.delete(url);
    }
  }

  /** Whether a board standing for a picture's shadow wears this texture, so a change of the picture changes a shadow. */
  throwsShadowWith(picture: Texture): boolean {
    for (const material of this.casterMaterials.values()) if (material.map === picture) return true;
    return false;
  }

  private casterMaterial(url: string): MeshBasicNodeMaterial {
    let material = this.casterMaterials.get(url);
    if (!material) {
      material = new MeshBasicNodeMaterial({
        map: this.pictureOf(url),
        alphaTest: CASTER_ALPHA_TEST,
        side: DoubleSide,
      });
      showOnceCome(material);
      this.casterMaterials.set(url, material);
    }
    return material;
  }

  /** Lets go of every sprite drawn, of the materials and frames they share, and of the square they are drawn on. */
  dispose(): void {
    this.square.dispose();
    for (const material of this.casterMaterials.values()) material.dispose();
    this.casterMaterials.clear();
    this.casters.clear();
    for (const material of this.materials.values()) material.dispose();
    for (const frame of this.frames.values()) frame.dispose();
    for (const { halo } of this.effected.values()) halo?.dispose();
    this.materials.clear();
    this.frames.clear();
    this.effected.clear();
    for (const drawn of this.drawn.values()) drawn.draped?.geometry.dispose();
    this.drawn.clear();
  }

  private material(key: string, sprite: TableWorldSprite): MeshBasicNodeMaterial {
    let material = this.materials.get(key);
    if (material) return material;
    const effects = effectsOf(sprite);
    if (effects && sprite.look.kind === 'picture') {
      material = this.effectedMaterial(key, sprite, sprite.look.url, effects);
      this.materials.set(key, material);
      return material;
    }
    const lying = sprite.order !== undefined;
    material = new MeshBasicNodeMaterial({
      transparent: true,
      alphaTest: 0.01,
      opacity: sprite.opacity ?? 1,
      depthWrite: !lying,
      side: sprite.twoSided || sprite.drapes ? DoubleSide : FrontSide,
      ...pullOf(sprite),
    });
    if (sprite.look.kind === 'colour') material.color = new Color(sprite.look.colour);
    else {
      material.map = this.texture(sprite.look, sprite.widthPx, sprite.heightPx);
      const whole = sprite.brightness === 1;
      if (sprite.look.kind === 'picture') material.colorNode = whole ? SHOWN : SHOWN_DIMMED;
      else if (!whole) material.colorNode = DIMMED;
      wearNumber(material, 'brightness', sprite.brightness);
    }
    this.dress(material, 'unlit');
    showOnceCome(material);
    this.materials.set(key, material);
    return material;
  }

  /**
   * The material of a picture drawn with effects laid on it, which take its colour, its opacity and
   * where its corners go from what they do at the moment, written into it each frame (see
   * {@link advance}); with the material of the halo round it where its edge glows, which neither writes
   * how near it lies, so that what lies behind the glow is still drawn there, nor is lit by the scene.
   */
  private effectedMaterial(
    key: string,
    sprite: TableWorldSprite,
    url: string,
    effects: SpritePictureEffects
  ): MeshBasicNodeMaterial {
    const lying = sprite.order !== undefined;
    const nodes = new PictureEffectNodes(effects.code, effects.lying, sprite.opacity ?? 1);
    const picture = this.pictureOf(url);
    const side = sprite.twoSided ? DoubleSide : FrontSide;
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      alphaTest: 0.01,
      depthWrite: !lying,
      side,
      ...pullOf(sprite),
    });
    material.map = picture;
    material.colorNode = nodes.colour(picture, -PICTURE_FINER, sprite.brightness);
    material.opacityNode = nodes.opacity;
    material.positionNode = nodes.placed(false);
    this.dress(material, 'unlit');
    showOnceCome(material);
    let halo: MeshBasicNodeMaterial | null = null;
    if (nodes.glows) {
      halo = new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        side,
        ...pullOf(sprite),
      });
      halo.map = picture;
      halo.colorNode = nodes.halo(picture, this.effectDetail);
      halo.opacityNode = nodes.opacity;
      halo.positionNode = nodes.placed(true);
      this.dress(halo, 'glow');
      showOnceCome(halo);
    }
    nodes.write(nodes.sampleAt(this.effectsAtMs, !this.effectsMove));
    this.effected.set(key, { nodes, halo, alike: `${effects.lying}|${effects.code}` });
    return material;
  }

  private texture(look: PicturedLook, width: number, height: number): Texture {
    if (look.kind === 'picture') return this.pictureOf(look.url);
    const key = frameKey(look, width, height);
    let frame = this.frames.get(key);
    if (!frame) {
      frame = new CanvasTexture(drawFrame(look, width, height));
      frame.colorSpace = SRGBColorSpace;
      this.frames.set(key, frame);
    }
    return frame;
  }

  /** Lets go of the materials and frames no sprite shows any more. */
  private forgetUnused(): void {
    const looks = new Set([...this.drawn.values()].map((drawn) => drawn.look));
    for (const [key, material] of this.materials) {
      if (looks.has(key)) continue;
      material.dispose();
      this.effected.get(key)?.halo?.dispose();
      this.effected.delete(key);
      this.materials.delete(key);
    }
    const frames = new Set(
      [...this.materials.values()].map((material) => material.map).filter((map) => map instanceof CanvasTexture)
    );
    for (const [key, frame] of this.frames) {
      if (frames.has(frame)) continue;
      frame.dispose();
      this.frames.delete(key);
    }
  }
}

/**
 * How many steps finer than the graphics card would pick a sprite's picture is read at as it is
 * drawn smaller than it is. The card blends two smaller copies of the picture, each made by
 * averaging, which comes out softer than the page draws a picture shrunk, and a piece's picture,
 * stood up to face the camera, is read at that size all over.
 */
const PICTURE_FINER = 1;

/**
 * The picture a sprite's material wears, and how bright it is drawn, one node of each for every sprite; see {@link
 * wornPicture}.
 */
const WORN = wornPicture(PICTURE_FINER);
const BRIGHTNESS = wornNumber('brightness');

/**
 * A picture whose colours carry its clearness, as a sprite's picture is held, shown as the page
 * shows it: its colours taken back apart from its clearness.
 */
const SHOWN = vec4(colourNode(WORN.rgb.div(max(WORN.a, float(0.0001)))), WORN.a);
/** The same, dimmed as the page dims one. */
const SHOWN_DIMMED = vec4(dimmed(SHOWN.rgb), WORN.a);
/** A picture whose colours are its own, dimmed as the page dims one. */
const DIMMED = vec4(dimmed(WORN.rgb), WORN.a);

/** Colours dimmed as the page dims a picture's, by scaling them as they are written, in sRGB. */
function dimmed(colours: Node<'vec3'>): Node<'vec3'> {
  return colourNode(sRGBTransferEOTF(colourNode(sRGBTransferOETF(colours)).mul(BRIGHTNESS)));
}

/** Draws a material wearing a picture only once the picture has come; one wearing a frame of its own is always drawn. */
function showOnceCome(material: MeshBasicNodeMaterial): void {
  const map = material.map;
  material.visible = !map || map instanceof CanvasTexture || map.image != null;
}

/**
 * What sprites sharing a material have alike: what they show, how bright and how clear, from which
 * sides, and whether they lie flat; and for a picture with effects laid on it, the effects, how they
 * move it and how finely they are drawn. A picture with none shares the material it always did.
 */
function lookKey(sprite: TableWorldSprite, effectDetail: PictureGlowDetail): string {
  const look = sprite.look;
  const shown =
    look.kind === 'picture'
      ? look.url
      : look.kind === 'colour'
        ? `colour:${look.colour}`
        : frameKey(look, sprite.widthPx, sprite.heightPx);
  const key = `${shown}|${sprite.brightness}|${sprite.opacity ?? 1}|${sprite.twoSided}|${sprite.order !== undefined}|${isHeld(sprite)}|${!!sprite.drapes}`;
  const effects = effectsOf(sprite);
  return effects ? `${key}|effects:${effects.code}|${effects.lying}|${effectDetail}` : key;
}

function frameKey(look: Extract<TableWorldLook, { kind: 'frame' }>, width: number, height: number): string {
  return JSON.stringify([look.bands, look.radiusPx, width, height]);
}

/**
 * A frame drawn as the page draws a box's border: each band inside the edge, rounded at the
 * corners, the inner edge of a band rounded the less the wider the band, and each band over the
 * ones before it.
 */
function drawFrame(look: Extract<TableWorldLook, { kind: 'frame' }>, width: number, height: number): HTMLCanvasElement {
  const detail = clamp(FRAME_MAX_PX / Math.max(width, height, 1), 0.25, FRAME_DETAIL);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * detail));
  canvas.height = Math.max(1, Math.round(height * detail));
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  context.scale(canvas.width / width, canvas.height / height);
  for (const band of look.bands) {
    const inner = Math.min(band.widthPx, width / 2, height / 2);
    context.beginPath();
    context.roundRect(0, 0, width, height, look.radiusPx);
    context.roundRect(inner, inner, width - inner * 2, height - inner * 2, Math.max(0, look.radiusPx - inner));
    context.fillStyle = band.colour;
    context.fill('evenodd');
  }
  return canvas;
}
