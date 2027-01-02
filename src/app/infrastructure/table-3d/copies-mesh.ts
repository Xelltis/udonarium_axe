import { type BufferGeometry, type Frustum, type FrustumArray, InstancedMesh, type Material } from 'three/webgpu';

/** Whether the meshes that draw nothing for now go through the drawing all the same. */
export interface SpareMeshes {
  areDrawn: boolean;
}

/**
 * A mesh drawn as many times over as there are copies of what it is now, and often none: as what draws a part of a wall
 * sunk into the floor while every such wall stands. One with none is looked at and told to the graphics card with each
 * picture like any other, for nothing. It is passed over here as one out of sight is, but where the card is to be readied
 * for what it will draw, so that the first copy of it has nothing to wait for.
 */
export class CopiesMesh extends InstancedMesh {
  constructor(
    geometry: BufferGeometry | undefined,
    material: Material | Material[] | undefined,
    most: number,
    private readonly spares: SpareMeshes
  ) {
    super(geometry, material, most);
  }

  override intersectsFrustum(frustum: Frustum | FrustumArray): boolean {
    return this.count > 0 ? super.intersectsFrustum(frustum) : this.spares.areDrawn;
  }
}
