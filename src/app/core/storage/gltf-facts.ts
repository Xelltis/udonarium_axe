import { isBinaryGltf } from '@axe/core/storage/model-file';

/** How many triangles a 3D model may draw, so one file cannot hold up every seat that draws it. */
export const MAX_MODEL_TRIANGLES = 200_000;

/** What a binary glTF file says of itself, read from its JSON alone before any of it is decoded. */
export interface GltfFacts {
  /** How many triangles its scene draws, each mesh counted as many times as it is placed. */
  readonly triangles: number;
  /** The extensions it uses, such as the compressions it needs decoders for. */
  readonly extensions: readonly string[];
  /**
   * How the scene a loader shows says it is laid on what it is drawn for, as its extras name it in
   * `{ "fit": ... }`, such as a wall joined to the walls beside it; empty where it says nothing.
   */
  readonly fit: string;
  /**
   * The leaves of the door hung in the doorway it has among its parts, as its nodes name them in their
   * extras by `{ "look": "door", "hinge": [x, y, z], "swing": deg }`; none where it has none.
   */
  readonly doorLeaves: readonly GltfDoorLeaf[];
  /**
   * For a wall joined to the walls beside it, how far the faces of its stretches stand off the line
   * they run along, in cells, as its file says how far their corners reach; left out for anything else.
   */
  readonly wallHalf?: number;
}

/** A leaf of a door: where its hinge stands from the middle of the doorway, across it and out of it, and how far it swings open about it, in degrees. */
export interface GltfDoorLeaf {
  readonly x: number;
  readonly z: number;
  readonly deg: number;
}

export interface GltfJson {
  scene?: number;
  scenes?: { nodes?: number[]; extras?: { fit?: unknown } }[];
  nodes?: GltfNode[];
  meshes?: { primitives?: GltfPrimitive[]; extras?: { targetNames?: unknown } }[];
  accessors?: { count?: number; min?: number[]; max?: number[] }[];
  extensionsUsed?: string[];
  animations?: { name?: unknown }[];
  materials?: { name?: unknown }[];
  extensions?: {
    VRMC_vrm?: { expressions?: { preset?: Record<string, unknown>; custom?: Record<string, unknown> } };
    VRM?: { blendShapeMaster?: { blendShapeGroups?: { name?: unknown; presetName?: unknown }[] } };
  };
}

interface GltfNode {
  mesh?: number;
  children?: number[];
  extras?: { part?: unknown; look?: unknown; hinge?: unknown; swing?: unknown };
  extensions?: { EXT_mesh_gpu_instancing?: { attributes?: Record<string, number> } };
}

interface GltfPrimitive {
  mode?: number;
  indices?: number;
  attributes?: Record<string, number>;
  targets?: unknown[];
  extras?: { targetNames?: unknown };
}

/** The chunk type of a binary glTF file's JSON, `JSON` read as a little-endian number. */
const JSON_CHUNK = 0x4e4f534a;

/** The primitive modes that draw triangles: a list, a strip and a fan. */
const TRIANGLES = 4;
const TRIANGLE_STRIP = 5;
const TRIANGLE_FAN = 6;

/** How many bytes open a binary glTF file before its JSON: its header and the JSON chunk's own. */
export const GLB_HEAD_BYTES = 20;

/**
 * What a binary glTF file held as a blob says of itself, read from its head and its JSON alone rather
 * than from the whole of it; null as {@link gltfFactsOf} has it.
 */
export async function gltfFactsOfBlob(blob: Blob): Promise<GltfFacts | null> {
  const head = await blob.slice(0, GLB_HEAD_BYTES).arrayBuffer();
  if (head.byteLength < GLB_HEAD_BYTES) return null;
  const length = new DataView(head).getUint32(12, true);
  return gltfFactsOf(await blob.slice(0, GLB_HEAD_BYTES + length).arrayBuffer());
}

/**
 * What a binary glTF file says of itself, or null for bytes that are not one or whose JSON cannot
 * be read. Only the scene a loader shows is counted, the one the file names or else its first, and
 * a node placed twice is counted twice, as a loader draws it.
 */
export function gltfFactsOf(bytes: ArrayBuffer): GltfFacts | null {
  const json = gltfJsonOf(bytes);
  if (!json) return null;
  try {
    const scene = json.scenes?.[json.scene ?? 0];
    const counted = new Map<number, number>();
    const counting = new Set<number>();
    const trianglesUnder = (index: number): number => {
      const known = counted.get(index);
      if (known !== undefined) return known;
      if (counting.has(index)) return 0;
      counting.add(index);
      const node = json.nodes?.[index];
      let triangles = node?.mesh === undefined ? 0 : meshTriangles(json, node.mesh) * instancesOf(json, node);
      for (const child of node?.children ?? []) triangles += trianglesUnder(child);
      counting.delete(index);
      counted.set(index, triangles);
      return triangles;
    };
    const triangles = (scene?.nodes ?? []).reduce((sum, index) => sum + trianglesUnder(index), 0);
    const fit = scene?.extras?.fit;
    const wallHalf = fit === 'joined' ? wallHalfOf(json) : null;
    return {
      triangles,
      extensions: Array.isArray(json.extensionsUsed) ? json.extensionsUsed : [],
      fit: typeof fit === 'string' ? fit : '',
      doorLeaves: (json.nodes ?? []).flatMap(doorLeafOf),
      ...(wallHalf === null ? {} : { wallHalf }),
    };
  } catch {
    return null;
  }
}

function doorLeafOf({ extras }: GltfNode): GltfDoorLeaf[] {
  if (extras?.look !== 'door' || !Array.isArray(extras.hinge)) return [];
  const [x, z, deg] = [extras.hinge[0], extras.hinge[2], extras.swing].map(Number);
  return [x, z, deg].every(Number.isFinite) ? [{ x, z, deg }] : [];
}

/**
 * How far the faces of a wall's plain stretches stand off the line they run along, which is east, on the
 * middle of them all: of a stretch uneven as rock is, its nearer side. Null where the file does not say.
 */
function wallHalfOf(json: GltfJson): number | null {
  const halves = (json.nodes ?? []).flatMap(({ mesh, extras }) => {
    if (mesh === undefined || extras?.part === 'hub' || extras?.look) return [];
    const boxes = (json.meshes?.[mesh]?.primitives ?? []).map(
      ({ attributes }) => json.accessors?.[attributes?.['POSITION'] ?? -1]
    );
    const near = Math.min(...boxes.map((box) => box?.min?.[2] ?? NaN));
    const far = Math.max(...boxes.map((box) => box?.max?.[2] ?? NaN));
    const half = Math.min(-near, far);
    return half > 0 ? [half] : [];
  });
  return halves.length > 0 ? halves.reduce((sum, half) => sum + half, 0) / halves.length : null;
}

/** The JSON of a binary glTF file, or null for bytes that are not one or whose JSON cannot be read. */
export function gltfJsonOf(bytes: ArrayBuffer): GltfJson | null {
  if (bytes.byteLength < GLB_HEAD_BYTES || !isBinaryGltf(new Uint8Array(bytes, 0, 8))) return null;
  const view = new DataView(bytes);
  const length = view.getUint32(12, true);
  if (view.getUint32(16, true) !== JSON_CHUNK || GLB_HEAD_BYTES + length > bytes.byteLength) return null;
  try {
    const json: unknown = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, GLB_HEAD_BYTES, length)));
    return json && typeof json === 'object' && !Array.isArray(json) ? (json as GltfJson) : null;
  } catch {
    return null;
  }
}

function meshTriangles(json: GltfJson, mesh: number): number {
  let triangles = 0;
  for (const primitive of json.meshes?.[mesh]?.primitives ?? []) {
    const corners = countOf(json, primitive.indices ?? primitive.attributes?.['POSITION']);
    const mode = primitive.mode ?? TRIANGLES;
    if (mode === TRIANGLES) triangles += Math.floor(corners / 3);
    else if (mode === TRIANGLE_STRIP || mode === TRIANGLE_FAN) triangles += Math.max(0, corners - 2);
  }
  return triangles;
}

/** How many times a node's mesh is drawn: once, or once for each instance it is placed at. */
function instancesOf(json: GltfJson, node: GltfNode): number {
  const attributes = node.extensions?.EXT_mesh_gpu_instancing?.attributes;
  if (!attributes) return 1;
  return Math.max(0, ...Object.values(attributes).map((accessor) => countOf(json, accessor)));
}

function countOf(json: GltfJson, accessor: number | undefined): number {
  const count = accessor === undefined ? 0 : json.accessors?.[accessor]?.count;
  return typeof count === 'number' && Number.isFinite(count) && count > 0 ? count : 0;
}
