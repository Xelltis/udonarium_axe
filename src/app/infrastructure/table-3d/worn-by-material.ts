import { float, materialReference, uniform, uniformTexture } from 'three/tsl';
import type { Material, Node, TextureNode } from 'three/webgpu';

/**
 * The picture whatever material is being drawn wears as its `map`, read that many steps finer than
 * the graphics card would pick.
 *
 * Every material laid with the one node is drawn by one shader, whatever each wears. A node that holds
 * a picture of its own makes a shader of its own for every picture, and a room of a hundred pieces has
 * the page work out a hundred. What it reads with is made here, rather than as the first material is
 * drawn, as the library does by itself: a node is told from another by what it holds, and one that
 * came to hold more after its first use would be taken for another.
 */
export function wornPicture(stepsFiner: number): Node<'vec4'> {
  const worn = materialReference('map', 'texture');
  worn.node = (uniformTexture() as TextureNode<'vec4'>).bias(float(-stepsFiner));
  return worn as unknown as Node<'vec4'>;
}

/** A number whatever material is being drawn was given with {@link wearNumber}, for one shader to serve them all. */
export function wornNumber(name: string): Node<'float'> {
  const worn = materialReference(`userData.${name}`, 'float');
  worn.node = uniform(0);
  return worn as unknown as Node<'float'>;
}

/** Gives a material the number {@link wornNumber} reads by the name. */
export function wearNumber(material: Material, name: string, value: number): void {
  material.userData[name] = value;
}
