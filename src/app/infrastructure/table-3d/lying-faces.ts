import { abs, float, length, max, positionWorld, smoothstep } from 'three/tsl';
import type { Node } from 'three/webgpu';

/** From how far up a face points it takes any of what lies over the ground, and from how far all of it. */
const LIES_FROM = 0.2;
const LIES_WHOLE = 0.9;

/**
 * How much a face lies as the ground does, from none standing to all of it lying, by how far up it
 * points: what is worked out for the ground from straight above, as the glow round a lamp is, holds for
 * it so far.
 */
export function lyingShare(up: Node<'float'>): Node<'float'> {
  return smoothstep(LIES_FROM, LIES_WHOLE, up);
}

const across = positionWorld.dFdx().cross(positionWorld.dFdy());

/**
 * How far up the face a point of the scene is on points, told by how the points round it stand: so for a
 * thing made without normals too, as a line or a picture is, and for a face seen from under as from above.
 */
export const FACING_UP: Node<'float'> = abs(across.y).div(max(length(across), float(1e-9)));
