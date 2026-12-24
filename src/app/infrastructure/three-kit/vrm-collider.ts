import type { VRMSpringBoneCollider } from '@pixiv/three-vrm-springbone';
import type { Object3D } from 'three';

/**
 * Hangs what keeps swinging parts off a body on a bone of it. Its world matrix is brought up to date with nothing told
 * back of whether that changed, which the library asks of a parent alone: so nothing may be hung on the collider itself.
 */
export function hangCollider(bone: Object3D, collider: VRMSpringBoneCollider): void {
  bone.add(collider as unknown as Object3D);
}
