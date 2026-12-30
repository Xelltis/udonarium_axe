import { materialKeyOf } from '@axe/core/storage/gltf-names';
import type { MaterialLook, ModelFinish } from '@axe/domain/tabletop/model-look';
import { litByLampsAsMade } from '@axe/infrastructure/table-3d/lamp-lighting';
import type { ModelEffectNodes } from '@axe/infrastructure/table-3d/model-effect-nodes';
import { picturesOf } from '@axe/infrastructure/three-kit/read-pictures';
import { float, materialEmissive, materialOpacity } from 'three/tsl';
import {
  Color,
  type Material,
  MeshBasicNodeMaterial,
  MeshLambertNodeMaterial,
  type MeshStandardMaterial,
  MeshStandardNodeMaterial,
  MeshToonNodeMaterial,
  type Node,
  type Side,
  type Texture,
  Vector2,
} from 'three/webgpu';

/**
 * How much of what a model's materials were made of is drawn: all of it, their metal, their
 * roughness and their bumps, or their colour and picture alone, lit evenly, which a screen that draws
 * the table lightly draws.
 */
export type ModelDetail = 'full' | 'plain';

/** The material a model is drawn with in the scene, whichever of the scene's kinds it is. */
export type ModelSceneMaterial = MeshLambertNodeMaterial | MeshStandardNodeMaterial | MeshToonNodeMaterial;

/**
 * What a material of a model was made of, kept once the material its file was read into is let go
 * of, for the scene's own to be made from however its piece has it drawn: its colour and picture, how
 * it lets light through, its metal, its roughness and its bumps, and the glow it gives off.
 */
export interface MadeMaterial {
  /** What the material is told apart by among the model's, as `materialKeyOf` has it. */
  readonly key: string;
  readonly color: Color;
  readonly map: Texture | null;
  readonly transparent: boolean;
  readonly opacity: number;
  readonly alphaTest: number;
  readonly side: Side;
  readonly vertexColors: boolean;
  readonly metalness: number;
  readonly roughness: number;
  readonly metalnessMap: Texture | null;
  readonly roughnessMap: Texture | null;
  readonly normalMap: Texture | null;
  readonly normalScale: Vector2;
  readonly emissive: Color;
  readonly emissiveMap: Texture | null;
  readonly emissiveIntensity: number;
  /** For a material of a thing with a fire in it, its colour while the fire is out, as its extras say: `{ "cold": [r, g, b] }`. */
  readonly cold?: Color;
  /** Every picture it wore, those the scene never draws among them. */
  readonly pictures: readonly Texture[];
  /**
   * Whether it was made as a drawn figure is, in the MToon a VRM is made with, which is how it is
   * drawn unless another finish is chosen.
   */
  readonly toon?: boolean;
  /** Whether it draws the outline of a figure in MToon, drawn by no other material. */
  readonly outline?: boolean;
}

/** Whether a material read is MToon, as a VRM is made with, as a node material or not. */
export function isMToon(material: Material): boolean {
  const flags = material as Partial<Record<'isMToonNodeMaterial' | 'isMToonMaterial', boolean>>;
  return flags.isMToonNodeMaterial === true || flags.isMToonMaterial === true;
}

/** What a material read from a model's file was made of, the material standing so far among the model's. */
export function madeMaterialOf(material: Material, index: number): MadeMaterial {
  const was = material as Partial<MeshStandardMaterial> & Material;
  return {
    key: materialKeyOf(material.name, index),
    color: was.color?.clone() ?? new Color(0xffffff),
    map: was.map ?? null,
    transparent: material.transparent,
    opacity: material.opacity,
    alphaTest: material.alphaTest,
    side: material.side,
    vertexColors: material.vertexColors,
    metalness: was.metalness ?? 0,
    roughness: was.roughness ?? 1,
    metalnessMap: was.metalnessMap ?? null,
    roughnessMap: was.roughnessMap ?? null,
    normalMap: was.normalMap ?? null,
    normalScale: was.normalScale?.clone() ?? new Vector2(1, 1),
    emissive: was.emissive?.clone() ?? new Color(0x000000),
    emissiveMap: was.emissiveMap ?? null,
    emissiveIntensity: was.emissiveIntensity ?? 1,
    pictures: picturesOf(material),
    ...coldOf(material),
    ...mtoonOf(material),
  };
}

/** What is kept of the colour a material says it has while the fire in its model is out. */
function coldOf(material: Material): Pick<MadeMaterial, 'cold'> {
  const { cold } = material.userData as { cold?: unknown };
  if (!Array.isArray(cold) || cold.length !== 3 || !cold.every((value) => Number.isFinite(value))) return {};
  return { cold: new Color(...(cold as [number, number, number])) };
}

/** A material as it is while the fire in its model is out: giving off no glow, in the colour it has cold. */
export function putOutMaterial(made: MadeMaterial): MadeMaterial {
  return { ...made, color: made.cold ?? made.color, emissive: new Color(0x000000), emissiveMap: null };
}

/** What is kept of a material made in MToon: that it is drawn as a figure, and whether it draws the figure's outline. */
function mtoonOf(material: Material): Pick<MadeMaterial, 'toon' | 'outline'> {
  if (!isMToon(material)) return {};
  return { toon: true, ...((material as { isOutline?: boolean }).isOutline ? { outline: true } : {}) };
}

/** Whether a material gives off a glow of its own that the scene keeps: only one of the app's own models does. */
function glowsAsMade(made: MadeMaterial, ownGlow: boolean): boolean {
  return ownGlow && made.emissive.getHex() !== 0;
}

/**
 * The pictures of a material the scene may draw it with, however its piece has it drawn: its colour's,
 * the picture of the glow it keeps, and at full detail those of its metal, its roughness and its
 * bumps. The rest it wore are never drawn.
 */
export function drawnPicturesOf(made: MadeMaterial, detail: ModelDetail, ownGlow: boolean): Texture[] {
  const drawn = [made.map, glowsAsMade(made, ownGlow) ? made.emissiveMap : null];
  if (detail === 'full') drawn.push(made.normalMap, made.metalnessMap, made.roughnessMap);
  return drawn.filter((picture): picture is Texture => picture !== null);
}

/**
 * A material of a model made as the scene's own, as its piece has it drawn. As it was made, it keeps
 * its metal, its roughness and its bumps at full detail and is lit evenly at plain; matt, it is lit
 * evenly whatever the detail; drawn as a figure, it is shaded in flat bands.
 *
 * A material a VRM was made with in MToon is drawn as a figure unless another finish is chosen, and
 * the outline MToon draws is left out, as nothing else draws it.
 *
 * Its colour is its own times the tint, or the tint alone where it is drawn plain, without its
 * picture. The glow it was made with, a neon tube's or a potion's, is kept as strong as it was made,
 * with the picture of that glow, only for one of the app's own models (`ownGlow`), made to glow on
 * purpose: one brought in may glow only as a way to look unlit, which would stand out of the dark of
 * a table. A glow its piece sets is given off by either.
 */
export function sceneMaterialFor(
  made: MadeMaterial,
  look: MaterialLook,
  finish: ModelFinish,
  detail: ModelDetail,
  ownGlow: boolean
): ModelSceneMaterial {
  const tint = look.tint ? new Color(look.tint) : null;
  const opacity = made.opacity * (look.opacity ?? 1);
  const keptGlow = glowsAsMade(made, ownGlow);
  const glow = look.glow
    ? { emissive: new Color(look.glow), emissiveMap: null, emissiveIntensity: look.glowStrength ?? 1 }
    : keptGlow
      ? {
          emissive: made.emissive,
          emissiveMap: made.emissiveMap,
          emissiveIntensity: look.glowStrength ?? made.emissiveIntensity,
        }
      : {};
  const common = {
    name: made.key,
    color: look.plain && tint ? tint : tint ? made.color.clone().multiply(tint) : made.color,
    map: look.plain ? null : made.map,
    transparent: made.transparent || opacity < 1,
    opacity,
    alphaTest: made.alphaTest,
    side: made.side,
    vertexColors: look.plain ? false : made.vertexColors,
    visible: !look.hidden && !made.outline,
    ...glow,
  };
  const bumps = detail === 'full' && made.normalMap ? { normalMap: made.normalMap, normalScale: made.normalScale } : {};
  const shaded = finish || (made.toon ? 'toon' : '');
  if (shaded === 'toon') return new MeshToonNodeMaterial({ ...common, ...bumps });
  if (shaded === 'matte' || detail === 'plain') return new MeshLambertNodeMaterial(common);
  const material = new MeshStandardNodeMaterial({
    ...common,
    ...bumps,
    metalness: look.metalness ?? made.metalness,
    roughness: look.roughness ?? made.roughness,
    metalnessMap: look.metalness === null && !look.plain ? made.metalnessMap : null,
    roughnessMap: look.roughness === null && !look.plain ? made.roughnessMap : null,
  });
  litByLampsAsMade(material);
  return material;
}

/**
 * Has a material of a piece's model, once the darkness is laid over it, drawn with the effects laid
 * on the piece's picture as `effects` write them each frame: its colour changed before it is lit; for
 * an edge that glows, a glow of its own added to what it gives off already; and where the model may be
 * drawn less than whole, drawn see-through, as opaque as the effects and what else thins the piece
 * leave it. A part cut out where its picture is clear stays cut out where it was, however faint the
 * model is drawn. Answers the material the mesh wearing it is first drawn with where the model may be
 * drawn less than whole (see {@link depthFirstFor}), or null.
 */
export function wearPictureEffects(
  material: ModelSceneMaterial,
  effects: ModelEffectNodes
): MeshBasicNodeMaterial | null {
  const madeClear = material.transparent;
  const cutOut = material.alphaTest > 0;
  material.colorNode = effects.colour(material.vertexColors, madeClear || cutOut);
  material.vertexColors = false;
  if (effects.glows) {
    const given = (material.emissiveNode as Node<'vec3'> | null) ?? materialEmissive;
    material.emissiveNode = given.add(effects.glow());
  }
  if (!effects.fades) return null;
  material.transparent = true;
  material.opacityNode = materialOpacity.mul(effects.opacity);
  if (cutOut) material.alphaTestNode = float(material.alphaTest).mul(effects.opacity);
  return depthFirstFor(material, madeClear);
}

/**
 * Where a model drawn faded lies, drawn before its colours so that of all it shows at a point only
 * what lies nearest the eye is coloured, and none of its own far side shows through it: a material that
 * writes how near each point of a mesh lies and no colour, cut out where the mesh's own material is,
 * a hair farther off so the mesh's colours drawn over it are not lost to it. A material made to let
 * light through writes none, so what lies behind it, of the model too, shows through it as it was made to.
 */
export function depthFirstFor(material: Material, madeClear: boolean): MeshBasicNodeMaterial {
  const worn = material as Material & { map?: Texture | null; alphaTest: number };
  return new MeshBasicNodeMaterial({
    name: `${material.name}#depth`,
    colorWrite: false,
    depthWrite: true,
    transparent: true,
    side: material.side,
    visible: material.visible && !madeClear,
    map: worn.alphaTest > 0 ? (worn.map ?? null) : null,
    alphaTest: worn.alphaTest,
    opacity: material.opacity,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}
