import { type ModelMotionFile, modelMotionFilesOf } from '@axe/domain/media/model-motion-files';
import { lookKeyOf } from '@axe/domain/tabletop/piece-model-setup';
import { Terrain } from '@axe/domain/tabletop/terrain';
import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import { type ModelEffectNodes, modelShownOf } from '@axe/infrastructure/table-3d/model-effect-nodes';
import { type MadeMaterial, madeMaterialOf } from '@axe/infrastructure/table-3d/model-materials';
import { type ModelPart, modelPartsOf, standingBoxOf } from '@axe/infrastructure/table-3d/model-placement';
import { postsOf, type WallKit } from '@axe/infrastructure/table-3d/wall-placement';
import { disposeObject } from '@axe/infrastructure/three-kit/dispose';
import { meshesOf } from '@axe/infrastructure/three-kit/model-faces';
import type { VrmRig } from '@axe/infrastructure/three-kit/vrm-rig';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { type Group, type Material, Matrix4, Mesh, type Object3D, Vector3 } from 'three/webgpu';

/**
 * What a model is drawn from: its scene once read, and how large it is as it was made. Only its scene
 * and its motions are kept of what its file was read into, not the reader's own store of the file.
 */
export interface LoadedModel {
  readonly gltf: Pick<GLTF, 'scene' | 'animations'>;
  readonly size: Vector3;
  /** The middle of its foot, as it was made: its box's middle across and its lowest point. */
  readonly foot: Vector3;
  /** Whether it plays any motion, which its every copy is then stood on its own to play. */
  readonly animated: boolean;
  /** Whether any of its meshes can be blended towards shapes, each copy as far as its own piece has it. */
  readonly shaped?: boolean;
  /**
   * What the materials of its meshes were made of, by the meshes' order in the model (see `meshesOf`):
   * what a copy drawn another way has its own materials made from. Shared by every copy read of the
   * same bytes, with the pictures they name.
   */
  readonly made: readonly MadeOfMesh[];
  /** Whether it keeps the glow it was made with, as only one of the app's own models does. */
  readonly ownGlow: boolean;
  /** For a VRM, the shapes it names and the parts of it that swing, made again for each copy. */
  readonly rig?: VrmRig;
  /**
   * Whether it is made to be stretched to the box it stands in, each way on its own, as a door or a
   * stair of any size is, rather than fitted inside it keeping its shape. Its scene says so in its
   * extras, as `{ "fit": "stretch" }`.
   */
  readonly stretch?: boolean;
  /**
   * Whether it is the kit a building is made of, its scene saying `{ "fit": "facade" }` in its extras:
   * a wall, a roof and a parapet, each one cell across, which are repeated to fill the block (see
   * `facadePlacementsOf`).
   */
  readonly facade?: boolean;
  /** For such a kit whose corners are round, how far in from each they reach, in cells: `{ "round": 0.5 }`. */
  readonly round?: number;
  /**
   * Whether it is one cell of something that runs along a block, its scene saying `{ "fit": "tile" }` in
   * its extras: made one cell square and of a height of one, it is repeated on every cell of the block
   * and stretched to the block's height, as a palisade is along its run.
   */
  readonly tile?: boolean;
  /**
   * Whether a tile keeps the height it was made at, in cells, whatever the height of its block, its
   * scene saying `{ "fit": "tile", "height": "made" }`: a crop stands as tall as it grows on a block
   * thin enough to walk over.
   */
  readonly madeHeight?: boolean;
  /**
   * Whether it is one cell of a wall that joins the walls beside it, its scene saying `{ "fit": "joined" }`
   * in its extras: an arm made from the middle of a cell out to its east side, and a hub that stands in
   * the middle, each made one cell across and of a height of one. The hub stands in the middle of every
   * cell of the block and an arm reaches out from it to each wall and door beside it, all stretched to
   * the block's height. A kit of more parts says in their extras what each is for (see `kitPartOf`).
   */
  readonly joined?: boolean;
  /** How many stretches of wall a joined wall's kit deals its plain pictures out over (see `KitPart.of`). */
  readonly bays?: number;
  /**
   * How tall a joined wall's kit was made, in cells, for one with parts that hold to its foot or its top (see
   * `KitPart.holds`).
   */
  readonly tall?: number;
  /** How far apart a joined wall's posts stand in a run of wall of a look, for one that has them so (see `WallKit.posts`). */
  readonly posts?: WallKit['posts'];
  /** How long its door takes to open or to shut, in milliseconds, where its scene says, as `{ "opensMs": 900 }` in its extras. */
  readonly opensMs?: number;
  /** Its meshes, each where it stands within the model measured from the model's foot. */
  readonly parts: readonly ModelPart[];
  /**
   * The mouths water pours from, measured from the model's foot, each node of the model saying where
   * its own is in its extras as `{ "spout": [x, y, z] }`: the mouth of a drain in a wall, facing the
   * way the model's south does.
   */
  readonly spouts?: readonly Vector3[];
  /**
   * For a copy read for a piece drawn with the effects on its picture, or drawn less than whole, as
   * one in stealth: what its materials are drawn with of them, written each frame (see `ModelEffectNodes`).
   */
  readonly effects?: ModelEffectNodes;
  /**
   * For such a copy that may be drawn less than whole: for each of its materials, the one each mesh
   * wearing it is first drawn with, to say where it lies (see `depthFirstFor`).
   */
  readonly depths?: ReadonlyMap<Material, Material>;
}

/** What the material of a mesh was made of, or of each of its materials where it wears several. */
export type MadeOfMesh = MadeMaterial | readonly MadeMaterial[];

/** What a copy read for a piece is drawn with of the effects on its picture, to be laid on it; nothing for none. */
export function shownWith(
  effects: ModelEffectNodes | null,
  depths: ReadonlyMap<Material, Material> | null
): Pick<LoadedModel, 'effects' | 'depths'> {
  return { ...(effects ? { effects } : {}), ...(depths ? { depths } : {}) };
}

/**
 * What the materials of a model's meshes were made of, by the meshes' order in the model, with the
 * materials they were read off, which are let go of once the scene's own take their place. A material
 * is told by where the file says it stands among the model's (`indexOf`), or where the file does not
 * say, by where it was first met walking the model.
 */
export function madeOf(
  scene: Object3D,
  indexOf: (material: Material) => number
): { made: MadeOfMesh[]; worn: Material[] } {
  const known = new Map<Material, MadeMaterial>();
  const one = (material: Material) => {
    let made = known.get(material);
    if (!made) {
      made = madeMaterialOf(material, indexOf(material));
      known.set(material, made);
    }
    return made;
  };
  const made = meshesOf(scene).map((found) => {
    const worn = found.material;
    return Array.isArray(worn) ? worn.map(one) : one(worn);
  });
  return { made, worn: [...known.keys()] };
}

/**
 * Where each material of a model read stands among the model's, as the file it was read from says,
 * which its key is made of. One the reader made of its own, as for an outline, is numbered past every
 * material of the file, so it never goes by the key of one of them.
 */
export function materialIndexIn(read: Partial<Pick<GLTF, 'parser'>>): (material: Material) => number {
  const told = read.parser?.associations as ReadonlyMap<unknown, { materials?: number } | undefined> | undefined;
  const inFile = (read.parser?.json as { materials?: unknown[] } | undefined)?.materials?.length ?? 0;
  const ownMade = new Map<Material, number>();
  return (material) => {
    const index = told?.get(material)?.materials ?? ownMade.get(material);
    if (index !== undefined) return index;
    const made = inFile + ownMade.size;
    ownMade.set(material, made);
    return made;
  };
}

/**
 * Lets go of all a model read holds: its meshes' shapes, its materials, and every picture its
 * materials were made of, those none of its materials is drawn with now among them.
 */
export function letGoOfWhole(loaded: LoadedModel): void {
  disposeObject(loaded.gltf.scene);
  for (const one of loaded.made.flat()) for (const picture of one.pictures) picture.dispose();
  letGoOfDepths(loaded);
}

/** Lets go of the materials a copy drawn less than whole is first drawn with, which no mesh of its own scene wears. */
export function letGoOfDepths(loaded: LoadedModel): void {
  for (const depth of loaded.depths?.values() ?? []) depth.dispose();
}

/** Lets go of the materials of a model's meshes alone, leaving their shapes and pictures to a copy that shares them. */
export function disposeMaterialsOf(root: Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
  });
}

/**
 * A copy of a model's scene, made by cloning it, measured as the model was when it was read: its size,
 * its foot and its parts the model's, each part the copy's own mesh at the same place in the walk of
 * the scene (see `meshesOf`). A model is measured once, as it stands when read, so a copy made as the
 * other stands posed by a motion stands as the other does. A copy whose meshes do not answer the
 * model's one for one is measured as it stands.
 */
export function measuredAs(other: LoadedModel, scene: Group): LoadedModel {
  const copies = meshesOf(scene);
  const placeOf = new Map<Object3D, number>(meshesOf(other.gltf.scene).map((mesh, index) => [mesh, index]));
  const parts = other.parts.map((part) => ({ ...part, mesh: copies[placeOf.get(part.mesh) ?? -1] }));
  if (copies.length !== placeOf.size || !parts.every((part) => part.mesh instanceof Mesh)) {
    return { ...measured({ scene, animations: other.gltf.animations }), made: other.made, ownGlow: other.ownGlow };
  }
  return { ...other, gltf: { scene, animations: other.gltf.animations }, parts: parts as ModelPart[] };
}

/** A model read and made over for the scene, measured: its size and foot as it stands, and its parts as made. */
export function measured(gltf: Pick<GLTF, 'scene' | 'animations'>): Omit<LoadedModel, 'made' | 'ownGlow'> {
  gltf.scene.updateMatrixWorld(true);
  const box = standingBoxOf(gltf.scene);
  const size = box.getSize(new Vector3());
  const middle = box.getCenter(new Vector3());
  const foot = new Vector3(middle.x, box.min.y, middle.z);
  const fromFoot = new Matrix4().makeTranslation(-foot.x, -foot.y, -foot.z);
  const extras = gltf.scene.userData as {
    fit?: unknown;
    height?: unknown;
    bays?: unknown;
    tall?: unknown;
    posts?: unknown;
    round?: unknown;
    opensMs?: unknown;
  };
  const fit = extras.fit;
  const facade = fit === 'facade';
  const tile = fit === 'tile';
  const madeHeight = tile && extras.height === 'made';
  const joined = fit === 'joined';
  const { parts, spouts } = modelPartsOf(gltf.scene, fromFoot, fit);
  const stretch = fit === 'stretch';
  const posts = joined ? postsOf(extras.posts) : undefined;
  return {
    gltf,
    size,
    foot,
    animated: gltf.animations.length > 0,
    shaped: meshesOf(gltf.scene).some((mesh) => (mesh.morphTargetInfluences?.length ?? 0) > 0),
    parts,
    stretch,
    facade,
    ...(facade && typeof extras.round === 'number' ? { round: extras.round } : {}),
    tile,
    madeHeight,
    joined,
    ...(joined && Number.isInteger(extras.bays) ? { bays: extras.bays as number } : {}),
    ...(joined && typeof extras.tall === 'number' && extras.tall > 0 ? { tall: extras.tall } : {}),
    ...(posts ? { posts } : {}),
    ...(Number.isFinite(extras.opensMs) ? { opensMs: extras.opensMs as number } : {}),
    ...(spouts.length ? { spouts } : {}),
  };
}

/**
 * Whether a model is drawn for a block of the world, which the moonlight greys at night, rather than for
 * a piece, whose colours the players tell pieces apart by and which keeps them.
 */
export function moonlitFor(model: TableWorldModel): boolean {
  return model.kind === Terrain.aliasName;
}

/**
 * The motions for VRM models a model laid is given: as the list of models carries them, or, for one
 * that carries none, as a figure on a stage, as they are now.
 */
export function motionsOfModel(model: TableWorldModel): readonly ModelMotionFile[] {
  return model.motions ?? modelMotionFilesOf(model.model.identifier);
}

/**
 * What a read model is kept by: where its bytes are, for a piece apart from a block, since the two
 * are made over differently for the moonlight (see `moonlitFor`) and one model may be drawn as both,
 * by how its piece has its materials drawn, where that is not as it was made, and by the effects on
 * its piece's picture and how opaque it is drawn, where it is drawn with any or less than whole. One that
 * may be thinned at any moment is kept as such, however opaque it is now.
 */
export function modelReadKeyOf(model: TableWorldModel): string {
  const shown = modelShownOf(model);
  if (!shown) return modelBaseKeyOf(model);
  const opacity = shown.mayFade ? 'any' : shown.others;
  return `${modelBaseKeyOf(model)}${SHOWN_READ}${shown.code}|${opacity}${shown.rimOnly ? '|rim' : ''}`;
}

/** The key a model read is kept by but for what is added for the effects it is drawn with and how opaque. */
export function modelBaseKeyOf(model: TableWorldModel): string {
  const look = lookKeyOf(model.model);
  const motions = motionsReadOf(motionsOfModel(model));
  return `${model.url}${moonlitFor(model) ? '' : PIECE_READ}${model.putOut ? PUT_OUT_READ : ''}${look ? `${LOOK_READ}${look}` : ''}${motions}`;
}

/** A key a model read is kept by, without what is added for the effects it is drawn with and how opaque. */
export function baseKeyOf(key: string): string {
  const shown = key.lastIndexOf(SHOWN_READ);
  return shown < 0 ? key : key.slice(0, shown);
}

/** Where a model's bytes are read from, and the motions for VRM models it is given. */
export interface ModelSource {
  readonly url: string;
  readonly motions: readonly ModelMotionFile[];
}

/**
 * What is added to the key a model is kept by for the motions it is given, each by its identifier, its
 * name and whether its bytes are held here, so the model is read again as they change or come in.
 */
export function motionsReadOf(motions: readonly ModelMotionFile[]): string {
  if (motions.length === 0) return '';
  return `${MOTIONS_READ}${motions.map((motion) => `${motion.identifier}:${motion.name}:${motion.url ? 1 : 0}`).join(',')}`;
}

/** What is added to the key a model drawn for a piece is kept by. */
const PIECE_READ = '#piece';
/** What is added to the key a model whose fire is out is kept by. */
const PUT_OUT_READ = '#out';

/** What is added to the key a model is kept by before the motions it is given. */
const MOTIONS_READ = '#motions=';
/** What is added, before the look itself, to the key a model drawn another way than it was made is kept by. */
const LOOK_READ = '#look=';
/** What is added, before the effects and how opaque it is drawn, to the key of a model drawn with them. */
const SHOWN_READ = '#shown=';
