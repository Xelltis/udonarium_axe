import { drawsWithoutGpu } from '@axe/core/util/graphics-acceleration';
import type { MinigamePose } from '@axe/infrastructure/minigame-3d/minigame-motion';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  type Material,
  type Mesh,
  MeshBasicMaterial,
  NormalBlending,
  type Object3D,
  PointLight,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
} from 'three/webgpu';

let withoutGpu: boolean | null = null;

/** Whether this browser draws without the GPU, asked once, as the asking makes a context of its own. */
export function drawingWithoutGpu(): boolean {
  withoutGpu ??= drawsWithoutGpu();
  return withoutGpu;
}

/** A texture of a canvas drawn in the page's colours, or none where there is no canvas. */
export function textureOf(canvas: HTMLCanvasElement | null): CanvasTexture | null {
  if (!canvas) return null;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** A picture that always faces the camera, drawn over what is behind it, hidden until it is placed. */
export function spriteOf(texture: CanvasTexture | null, additive = false): Sprite {
  const material = new SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    blending: additive ? AdditiveBlending : NormalBlending,
  });
  const sprite = new Sprite(material);
  sprite.renderOrder = 10;
  sprite.visible = false;
  return sprite;
}

/** Stands a thing where a pose has it. */
export function place(object: Object3D, pose: MinigamePose): void {
  object.position.set(pose.x, pose.y, pose.z);
  object.rotation.set(pose.rx, pose.ry, pose.rz);
}

/**
 * The light a look's model marks with an empty node, where it does: extras `lamp` gives its colour, how
 * strong it is and how far it reaches.
 */
export function lampOf(node: Object3D): PointLight | null {
  if (node.userData['part'] !== 'lamp') return null;
  const [r, g, b, intensity, distance] = node.userData['lamp'] as number[];
  const lamp = new PointLight(new Color(r, g, b), intensity, distance, 2);
  lamp.position.copy(node.position);
  return lamp;
}

/**
 * A copy of a thing drawn see-through, its materials copied so that the thing's own stay as they are.
 * The copies are put on the list given, for whoever lets go of the copy to let go of them.
 */
export function seeThroughCopy(thing: Object3D, opacity: number, materials: Material[]): Object3D {
  const copy = thing.clone();
  copy.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const material = (mesh.material as Material).clone();
    material.transparent = true;
    material.opacity = opacity;
    material.depthWrite = false;
    materials.push(material);
    mesh.material = material;
    mesh.castShadow = false;
  });
  return copy;
}

/** A flat frame lying on the cloth about its middle, around a box so wide and so deep, its edge so wide. */
export function frameGeometry(width: number, depth: number, edge: number): BufferGeometry {
  const outX = width / 2 + edge;
  const outZ = depth / 2 + edge;
  const inX = width / 2;
  const inZ = depth / 2;
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array([
        -outX,
        0,
        -outZ,
        outX,
        0,
        -outZ,
        outX,
        0,
        outZ,
        -outX,
        0,
        outZ,
        -inX,
        0,
        -inZ,
        inX,
        0,
        -inZ,
        inX,
        0,
        inZ,
        -inX,
        0,
        inZ,
      ]),
      3
    )
  );
  geometry.setIndex([0, 4, 1, 1, 4, 5, 1, 5, 2, 2, 5, 6, 2, 6, 3, 3, 6, 7, 3, 7, 0, 0, 7, 4]);
  return geometry;
}

/** The material of the light laid over what the pointer is on, coloured as the look has it when it is laid. */
export function litMaterial(): MeshBasicMaterial {
  return new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide });
}

/**
 * Colours the light laid over what the pointer is on: added to what is under it where the look's cloth
 * is dark, laid over it in ink where the cloth is light enough that an added light would not show.
 */
export function tintLit(material: MeshBasicMaterial, glow: string, ink: string | null, opacity: number): void {
  material.color.set(ink ?? glow);
  material.blending = ink ? NormalBlending : AdditiveBlending;
  material.opacity = opacity;
  material.needsUpdate = true;
}
