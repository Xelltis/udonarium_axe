import { type Object3D, Vector3 } from 'three/webgpu';

/** Where the scene is seen from: the point the eye is at, null for one that sees everything square on, and the way it looks. */
export interface SeeingEye {
  readonly at: Vector3 | null;
  readonly looks: Vector3;
}

/** Where something flat stands, before it is lifted: its middle, the way its front faces, and its size. */
export interface FlatStand {
  readonly middle: Vector3;
  readonly front: Vector3;
  readonly width: number;
  readonly height: number;
}

/** The least of the way the eye looks, or of how far it is off, that a lift is worked out by, for one that sees a thing edge on. */
const LEAST_FACING = 0.05;
const MOST_NEARER = 0.5;

const away = new Vector3();

/**
 * Draws something flat as far ahead of what stands in its plane as if it were lifted off the plane to
 * whichever side the eye is on, and yet at the very same place on the screen: it is drawn nearer the eye
 * and as much smaller, or for an eye that sees square on moved along the way the eye looks. Lifted straight
 * off its plane, all it shows would be drawn a part of a pixel aside.
 */
export function liftToEye(object: Object3D, stand: FlatStand, liftPx: number, { at, looks }: SeeingEye): void {
  const { middle, front, width, height } = stand;
  if (!at) {
    const facing = Math.max(LEAST_FACING, Math.abs(front.dot(looks)));
    object.position.copy(middle).addScaledVector(looks, -liftPx / facing);
    object.scale.set(width, height, 1);
    return;
  }
  away.copy(middle).sub(at);
  const offPlane = Math.abs(front.dot(away));
  const share = 1 - Math.min(MOST_NEARER, liftPx / Math.max(offPlane, Number.EPSILON));
  object.position.copy(at).addScaledVector(away, share);
  object.scale.set(width * share, height * share, 1);
}
