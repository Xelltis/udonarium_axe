import { GROUND_FACE_PICTURES } from '@axe/domain/tabletop/ground/ground-face-pictures';
import type { GroundFace } from '@axe/domain/tabletop/ground/ground-treads';
import type { GroundFaceMesh } from '@axe/domain/tabletop/world/stepped-ground-mesh';
import { attribute, texture, uv, vec4 } from 'three/tsl';
import {
  BufferAttribute,
  BufferGeometry,
  Float32BufferAttribute,
  FrontSide,
  Group,
  type Material,
  Mesh,
  MeshLambertNodeMaterial,
  RepeatWrapping,
  type Texture,
} from 'three/webgpu';

/** How many cells a tile of them runs, across and up. */
const FACE_TILE_CELLS = 2;

/** What of the scene is needed to draw them: a picture by where it is read from, and the veil laid over a material. */
export interface GroundFaceSources {
  pictureOf(url: string): Texture;
  cover(material: Material): void;
}

/**
 * The faces levelled ground drops by, and the tops of its stairs, each kind drawn in one go in its own stuff, as light
 * as the mesh says it is, and throwing its shadow on what lies at its foot.
 */
export class GroundFacesLayer {
  readonly group = new Group();
  private readonly materials = new Map<GroundFace, MeshLambertNodeMaterial>();
  private laid: readonly GroundFaceMesh[] = [];

  constructor(private readonly sources: GroundFaceSources) {}

  /** Lays these in place of those before; whether that changed anything. */
  set(faces: readonly GroundFaceMesh[]): boolean {
    if (faces === this.laid || (faces.length < 1 && this.laid.length < 1)) return false;
    this.clear();
    this.laid = faces;
    for (const face of faces) {
      const mesh = new Mesh(faceGeometryOf(face), this.materialOf(face.face));
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    return true;
  }

  dispose(): void {
    this.clear();
    for (const material of this.materials.values()) material.dispose();
    this.materials.clear();
  }

  private clear(): void {
    for (const mesh of this.group.children as Mesh[]) mesh.geometry.dispose();
    this.group.clear();
    this.laid = [];
  }

  private materialOf(face: GroundFace): MeshLambertNodeMaterial {
    const kept = this.materials.get(face);
    if (kept) return kept;
    const picture = this.sources.pictureOf(GROUND_FACE_PICTURES[face]);
    picture.wrapS = picture.wrapT = RepeatWrapping;
    const material = new MeshLambertNodeMaterial({ side: FrontSide });
    material.colorNode = vec4(texture(picture, uv()).rgb.mul(attribute('tone', 'float')), 1);
    this.sources.cover(material);
    this.materials.set(face, material);
    return material;
  }
}

function faceGeometryOf(face: GroundFaceMesh): BufferGeometry {
  const count = face.points.length / 3;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const at = i * 3;
    positions.set([face.points[at], face.points[at + 2], face.points[at + 1]], at);
    normals.set([face.normals[at], face.normals[at + 2], face.normals[at + 1]], at);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute(
    'uv',
    new Float32BufferAttribute(
      face.uvs.map((cells) => cells / FACE_TILE_CELLS),
      2
    )
  );
  geometry.setAttribute('tone', new Float32BufferAttribute(face.tones, 1));
  geometry.setIndex(new BufferAttribute(face.triangles, 1));
  return geometry;
}
